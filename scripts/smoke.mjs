#!/usr/bin/env node
/**
 * Real-key smoke test for the Aether Research backend.
 *
 * Usage:
 *   node scripts/smoke.mjs http://localhost:3000
 *
 * It checks the live server (no mock), then runs two real research jobs through
 * /api/agent with an already-approved spec — 5 pages and 15 pages on
 * "Compare RAG vs fine-tuning" — and exports each result through /api/pdf.
 *
 * The script fails loudly if the output looks like a mock, a digest, a
 * fabricated paper, or a short/unsourced report. It never prints an API key.
 */

import process from "node:process";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/+$/, "");
const TOPIC = "Compare RAG vs fine-tuning";
const FIXTURE_MARKERS = [
  "Stanford HAI",
  "Speculative Decoupling",
  "2403.11894",
  "9482104",
  "s42256-025-00892",
  "hai.stanford.edu/reports/2026-sota",
  "10.1145/3618257",
  "w3.org/TR/2026/wd-spec",
  "Offloading intermediate verification passes",
];
const DIGEST_MARKERS = [
  "this is not a research paper",
  "source digest",
  "deterministic extractive",
  "verbatim evidence",
];
const RELEVANCE =
  /retrieval[- ]augmented|\brag\b|fine[- ]?tun|language model|\bllm\b|embedding|vector|prompt|hallucinat|inference|training/i;

/**
 * Optional real keys for a deployment that has no server-side keys. They are
 * sent as BYOK headers and never printed. Local `.env.local` is read only when
 * the matching variable is not already in the environment.
 */
function loadLocalEnv() {
  const filename = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(filename)) return;
  for (const line of fs.readFileSync(filename, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (!key || process.env[key] !== undefined) continue;
    process.env[key] = (match[2] ?? "").trim();
  }
}

loadLocalEnv();

const BYOK = {
  groq: process.env.GROQ_API_KEY?.trim(),
  openrouter: process.env.OPENROUTER_API_KEY?.trim(),
  tavily: process.env.TAVILY_API_KEY?.trim(),
};
const HAS_BYOK = Boolean(BYOK.groq || BYOK.openrouter || BYOK.tavily);

function keyHeaders() {
  return {
    ...(BYOK.groq ? { "x-groq-key": BYOK.groq } : {}),
    ...(BYOK.openrouter ? { "x-openrouter-key": BYOK.openrouter } : {}),
    ...(BYOK.tavily ? { "x-tavily-key": BYOK.tavily } : {}),
  };
}

const OUTLINE_WEIGHTS = [0.16, 0.12, 0.37, 0.17, 0.08, 0.1];
const OUTLINE_HEADINGS = [
  "Abstract & Introduction",
  "Methodology",
  "Findings",
  "Discussion",
  "Limitations",
  "Conclusion & future directions",
];

function outlineForPages(pages) {
  let allocated = 0;
  return OUTLINE_HEADINGS.map((heading, index) => {
    if (index === OUTLINE_HEADINGS.length - 1) {
      return {
        heading,
        pages: Math.max(0.2, Math.round((pages - allocated) * 10) / 10),
      };
    }
    const value = Math.max(
      0.2,
      Math.round(pages * (OUTLINE_WEIGHTS[index] ?? 0.1) * 10) / 10
    );
    allocated += value;
    return { heading, pages: value };
  });
}

function makeSpec(pages) {
  return {
    topic: TOPIC,
    mode: "deep",
    pages,
    audience: "technical decision-makers",
    purpose: "research report",
    tone: "academic",
    citationStyle: "numbered",
    language: "English",
    focus:
      "accuracy, cost, latency, data freshness, hallucination risk, maintenance, privacy and best use cases",
    mustInclude: ["comparison table"],
    outline: outlineForPages(pages),
  };
}

function proseWords(markdown) {
  return (
    markdown
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\[S\d+\]/g, " ")
      .replace(/[#>*_`|-]/g, " ")
      .match(/\S+/g) ?? []
  ).length;
}

function contentPages(markdown) {
  return Math.round((proseWords(markdown) / 450) * 10) / 10;
}

function sectionWords(markdown) {
  const sections = [];
  const parts = markdown.split(/\r?\n(?=##\s+)/);
  for (const part of parts) {
    const match = part.match(/^##\s+(.+?)\s*$/m);
    if (!match?.[1]) continue;
    const body = part.slice(part.indexOf(match[0]) + match[0].length);
    sections.push({ heading: match[1].trim(), words: proseWords(body) });
  }
  return sections;
}

function hasHeading(markdown, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^#{2,3}\\s+(?:\\d+\\.\\s*)?${escaped}\\b`, "im").test(markdown);
}

function fail(message) {
  const error = new Error(message);
  error.smokeFailure = true;
  throw error;
}

function assert(condition, message) {
  if (!condition) fail(message);
}

async function readJson(response, label) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    fail(`${label} returned non-JSON (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }
}

function assertErrorShape(body, label) {
  assert(body && typeof body === "object", `${label}: error body is not an object`);
  assert(body.error && typeof body.error === "object", `${label}: error is not an object`);
  assert(typeof body.error.code === "string", `${label}: error.code is missing`);
  assert(typeof body.error.message === "string", `${label}: error.message is missing`);
  if (body.error.retryAfterSeconds !== undefined) {
    assert(
      typeof body.error.retryAfterSeconds === "number",
      `${label}: error.retryAfterSeconds is not a number`
    );
  }
}

async function checkHealth() {
  const response = await fetch(`${BASE}/api/health`, {
    headers: { "Cache-Control": "no-store", ...keyHeaders() },
    signal: AbortSignal.timeout(30_000),
  });
  assert(response.ok, `/api/health returned HTTP ${response.status}`);
  const health = await readJson(response, "/api/health");

  const serverHasLlm = health.llm?.groq === true || health.llm?.openrouter === true;
  assert(
    serverHasLlm || HAS_BYOK,
    "/api/health reports no LLM key and no BYOK key was supplied — set GROQ_API_KEY/OPENROUTER_API_KEY in the environment or .env.local"
  );

  assert(
    typeof health.limits?.researchPerHour === "number" && health.limits.researchPerHour > 0,
    "/api/health is missing limits.researchPerHour"
  );
  assert(
    typeof health.limits?.remaining === "number" && health.limits.remaining >= 0,
    "/api/health is missing limits.remaining"
  );

  const notes = health.models?.notes ?? [];
  console.log(
    `health: groq=${health.llm.groq} openrouter=${health.llm.openrouter} tavily=${
      health.search?.tavily === true
    } keyless=${health.search?.keyless === true} model=${health.model} limit=${
      health.limits.researchPerHour
    }/h remaining=${health.limits.remaining}${HAS_BYOK ? " (BYOK keys supplied)" : ""}`
  );
  for (const note of notes) console.log(`  health note: ${note}`);
  return health;
}

/** Verify the two routes return the structured error shape. */
async function checkErrorShapes() {
  const agent = await fetch(`${BASE}/api/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not json",
  });
  assert(agent.status === 400, `/api/agent invalid JSON should be 400, got ${agent.status}`);
  assertErrorShape(await readJson(agent, "/api/agent"), "/api/agent");

  const pdf = await fetch(`${BASE}/api/pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "", markdown: "", sources: "nope" }),
  });
  assert(pdf.status === 400, `/api/pdf invalid body should be 400, got ${pdf.status}`);
  assertErrorShape(await readJson(pdf, "/api/pdf"), "/api/pdf");

  console.log("error shape: /api/agent and /api/pdf return {error:{code,message}}");
}

/** Parse one text/event-stream POST into a list of JSON events. */
async function runAgent(pages, timeoutMs) {
  const chatId = `smoke-${pages}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const started = Date.now();
  const response = await fetch(`${BASE}/api/agent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      "Cache-Control": "no-store",
      ...keyHeaders(),
    },
    body: JSON.stringify({
      chatId,
      messages: [
        { role: "user", content: TOPIC },
        { role: "user", content: "go ahead" },
      ],
      mode: "deep",
      spec: makeSpec(pages),
      report: null,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = await readJson(response, "/api/agent");
    assertErrorShape(body, "/api/agent");
    fail(
      `/api/agent returned HTTP ${response.status} ${body.error.code}: ${body.error.message}`
    );
  }
  assert(
    (response.headers.get("content-type") ?? "").includes("text/event-stream"),
    `/api/agent did not return text/event-stream (got ${response.headers.get("content-type")})`
  );

  const events = [];
  const decoder = new TextDecoder("utf-8");
  const reader = response.body.getReader();
  let buffer = "";

  const consume = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("");
    if (!data) return;
    try {
      events.push(JSON.parse(data));
    } catch {
      fail(`SSE event was not valid JSON: ${data.slice(0, 200)}`);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      consume(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) consume(buffer);

  return { events, durationMs: Date.now() - started, chatId };
}

function analyzeRun(label, pages, result) {
  const { events, durationMs } = result;
  const reports = events.filter((event) => event.type === "report");
  const done = events.filter((event) => event.type === "done");
  const errors = events.filter((event) => event.type === "error");
  const thinking = events
    .filter((event) => event.type === "thinking")
    .map((event) => event.message)
    .filter(Boolean);
  const tokenText = events
    .filter((event) => event.type === "token" || event.type === "report_token")
    .map((event) => event.text)
    .join("\n");

  assert(events.length > 0, `${label}: the server streamed no events`);
  assert(done.length === 1, `${label}: expected exactly one done event, got ${done.length}`);
  assert(
    events[events.length - 1]?.type === "done",
    `${label}: done was not the final event (last: ${events[events.length - 1]?.type})`
  );
  if (reports.length !== 1) {
    const sequence = events.map((event) => event.type);
    console.log(`[${label}] event sequence: ${sequence.join(" -> ")}`);
    for (const error of errors) console.log(`[${label}] server error event: ${error.message}`);
    for (const note of thinking.filter((message) =>
      /failed \(|rate limit|429|retry|timed out|switching to|no fallback|section|page check/i.test(message)
    )) {
      console.log(`[${label}] server note: ${note}`);
    }
    if (tokenText.trim()) {
      console.log(`[${label}] streamed text tail:\n${tokenText.slice(-2500)}`);
    }
  }
  assert(reports.length === 1, `${label}: expected exactly one report event, got ${reports.length}`);
  const report = reports[0];

  const allText = `${report.title}\n${report.markdown}\n${JSON.stringify(report.sources)}\n${tokenText}`;
  for (const marker of FIXTURE_MARKERS) {
    assert(
      !allText.toLowerCase().includes(marker.toLowerCase()),
      `${label}: mock fixture text "${marker}" appeared in the output`
    );
  }

  const lowerMarkdown = report.markdown.toLowerCase();
  for (const marker of DIGEST_MARKERS) {
    assert(
      !lowerMarkdown.includes(marker),
      `${label}: output contains extractive/source-digest marker "${marker}"`
    );
  }
  assert(
    !/\[\s*(?:\.\.\.|\u2026)\s*\]/.test(report.markdown),
    `${label}: output contains [...] extractive fragments`
  );

  for (const heading of [
    "Abstract",
    "Introduction",
    "Methodology",
    "Findings",
    "Discussion",
    "Limitations",
    "Conclusion",
  ]) {
    assert(hasHeading(report.markdown, heading), `${label}: required heading "${heading}" is missing`);
  }

  const sources = Array.isArray(report.sources) ? report.sources : [];
  assert(sources.length >= 6, `${label}: only ${sources.length} sources (need at least 6)`);
  const relevant = sources.filter((source) =>
    RELEVANCE.test(`${source.title ?? ""} ${source.snippet ?? ""}`)
  );
  assert(
    relevant.length >= 6,
    `${label}: only ${relevant.length} of ${sources.length} sources look relevant to RAG vs fine-tuning`
  );

  const delivered = Number(report.pagesDelivered);
  const measured = contentPages(report.markdown);
  const diagnostics = {
    label,
    pagesRequested: pages,
    pagesDelivered: Number.isFinite(delivered) ? delivered : measured,
    pagesMeasured: measured,
    sources: sources.length,
    relevantSources: relevant.length,
    providers: Array.isArray(report.providers) ? report.providers : [],
    durationMs,
    errors,
    thinking,
    sectionWords: sectionWords(report.markdown),
  };
  logDiagnostics(diagnostics);

  assert(Number.isFinite(delivered), `${label}: report.pagesDelivered is missing`);
  assert(
    Math.abs(delivered - pages) <= 1,
    `${label}: delivered ${delivered} content pages against ${pages} requested (tolerance ±1)`
  );
  assert(
    Math.abs(measured - pages) <= 1,
    `${label}: measured ${measured} content pages from markdown against ${pages} requested (tolerance ±1)`
  );

  // Methodology providers must equal the providers the server says answered.
  const match = report.markdown.match(/Language model providers? used:\s*(.+)/i);
  assert(match?.[1], `${label}: Methodology does not state which providers answered`);
  const listed = match[1]
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const actual = Array.isArray(report.providers) ? report.providers : [];
  assert(listed.length > 0, `${label}: Methodology provider list is empty`);
  assert(
    listed.join(" | ") === actual.join(" | "),
    `${label}: Methodology lists [${listed.join(", ")}] but the run used [${actual.join(", ")}]`
  );
  assert(
    !/none\s*[—-]\s*no model returned text/i.test(match[1]),
    `${label}: Methodology says no model answered, yet a report was emitted`
  );

  diagnostics.providers = actual.length ? actual : listed;

  return { report, diagnostics };
}

async function exportPdf(label, pages, report) {
  const started = Date.now();
  const response = await fetch(`${BASE}/api/pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: report.title,
      markdown: report.markdown,
      sources: report.sources,
      pages,
      citationStyle: "numbered",
    }),
    signal: AbortSignal.timeout(120_000),
  });

  if (!response.ok) {
    const body = await readJson(response, "/api/pdf");
    assertErrorShape(body, "/api/pdf");
    fail(`/api/pdf returned HTTP ${response.status} ${body.error.code}: ${body.error.message}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  assert(bytes.byteLength > 1000, `${label}: PDF is suspiciously small (${bytes.byteLength} bytes)`);
  assert(
    Buffer.from(bytes.subarray(0, 4)).toString("latin1") === "%PDF",
    `${label}: response is not a PDF`
  );

  const contentPagesHeader = Number(response.headers.get("x-pdf-content-pages"));
  const physicalPages = Number(response.headers.get("x-pdf-pages"));
  const targetPages = Number(response.headers.get("x-pdf-target-pages"));
  assert(
    Number.isFinite(contentPagesHeader),
    `${label}: X-Pdf-Content-Pages header is missing`
  );
  assert(
    Math.abs(contentPagesHeader - pages) <= 1,
    `${label}: PDF reports ${contentPagesHeader} content pages against ${pages} requested (±1)`
  );
  assert(
    targetPages === pages,
    `${label}: PDF Target length is ${targetPages || "missing"} but the approved brief asked for ${pages}`
  );

  return {
    bytes: bytes.byteLength,
    physicalPages,
    contentPages: contentPagesHeader,
    targetPages,
    onTarget: response.headers.get("x-pdf-on-target"),
    durationMs: Date.now() - started,
  };
}

function logDiagnostics(diagnostics) {
  console.log(`\n[${diagnostics.label}] ${diagnostics.pagesDelivered} pages, ${diagnostics.sources} sources`);
  console.log(
    `  per-section words: ${diagnostics.sectionWords
      .map((section) => `${section.heading}=${section.words}`)
      .join(" | ")}`
  );
  const failures = diagnostics.thinking.filter((message) =>
    /failed \(|rate limit|429|retry|timed out|switching to|no fallback/i.test(message)
  );
  if (failures.length) {
    console.log("  provider errors / retries:");
    for (const message of failures) console.log(`    - ${message}`);
  } else {
    console.log("  provider errors / retries: none");
  }
  if (diagnostics.errors.length) {
    for (const error of diagnostics.errors) {
      console.log(`  recoverable error event: ${error.message}`);
    }
  }
  if (diagnostics.pagesDelivered + 1 < diagnostics.pagesRequested) {
    console.log(
      `  SHORT: requested ${diagnostics.pagesRequested}, delivered ${diagnostics.pagesDelivered}`
    );
  }
}

async function main() {
  console.log(`smoke: ${BASE}`);
  await checkHealth();
  await checkErrorShapes();

  const results = [];
  for (const pages of [5, 15]) {
    const label = `${pages}-page`;
    console.log(`\n[${label}] starting real research run (deep mode)...`);
    const run = await runAgent(pages, pages >= 15 ? 15 * 60_000 : 8 * 60_000);
    const analyzed = analyzeRun(label, pages, run);
    const pdf = await exportPdf(label, pages, analyzed.report);
    console.log(
      `  pdf: ${pdf.physicalPages} physical pages, ${pdf.contentPages} content pages, ${pdf.bytes} bytes, ${Math.round(
        pdf.durationMs / 1000
      )}s`
    );
    results.push({ ...analyzed.diagnostics, pdf });
  }

  console.log("\nResults");
  console.log(
    "| Run | Pages requested | Pages delivered | Sources | Providers used | Agent time | PDF content pages |"
  );
  console.log("| --- | ---: | ---: | ---: | --- | ---: | ---: |");
  for (const result of results) {
    console.log(
      `| ${result.label} | ${result.pagesRequested} | ${result.pagesDelivered} | ${result.sources} | ${result.providers.join(
        ", "
      )} | ${Math.round(result.durationMs / 1000)}s | ${result.pdf.contentPages} |`
    );
  }
  console.log("\nsmoke: PASS");
}

main().catch((error) => {
  console.error(`\nsmoke: FAIL — ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
