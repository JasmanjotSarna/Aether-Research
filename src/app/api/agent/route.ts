import { randomUUID } from "node:crypto";
import type { AgentEvent } from "@/lib/contract";
import { availableProviders } from "@/lib/llm/provider";
import { validateProviderModels } from "@/lib/llm/models";
import { resolveKeys, hasByok } from "@/lib/config";
import { createSSEStream } from "@/lib/sse";
import { parseAgentRequest } from "@/lib/agent/request";
import { routeRequest } from "@/lib/agent/router";
import { runAgent } from "@/lib/agent/runner";
import { checkResearchRate, clientIp } from "@/lib/http/rateLimit";
import { apiError, codeForStatus, logApiError } from "@/lib/http/error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_BODY_BYTES = 1_000_000;

export async function POST(request: Request): Promise<Response> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return apiError(413, "payload_too_large", "Request body is too large.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const parsed = parseAgentRequest(body);
  if (!parsed.ok) {
    return apiError(parsed.status, codeForStatus(parsed.status), parsed.message);
  }

  const keys = resolveKeys(request.headers);
  const configured = availableProviders(keys);
  let validated: Awaited<ReturnType<typeof validateProviderModels>> | null = null;
  if (configured.length > 0) {
    try {
      validated = await validateProviderModels(configured);
    } catch (error) {
      // Validation is best-effort; keep the configured providers and log why.
      logApiError("model_validation_failed", error);
    }
  }
  const providers = validated?.providers ?? configured;
  const modelNotes = validated?.summary.notes ?? [];
  // One server-generated id for the whole response, including heartbeats.
  const runId = randomUUID();
  const meta = { chatId: parsed.data.chatId, runId };
  let route: ReturnType<typeof routeRequest>;
  try {
    route = routeRequest({
      messages: parsed.data.messages,
      mode: parsed.data.mode,
      hasReport: Boolean(parsed.data.report),
      spec: parsed.data.spec ?? null,
      answers: parsed.data.answers,
      action: parsed.data.action,
    });
  } catch (error) {
    logApiError("router_failed", error);
    return apiError(
      500,
      "internal_error",
      "The research request could not be understood. Try rephrasing it.",
      undefined,
      error
    );
  }

  // Best-effort quota: RATE_LIMIT_PER_HOUR research runs per IP per hour
  // (default 20). BYOK requests are not counted. This is per serverless
  // instance, not a global limit, so the response is a plain 429 JSON error
  // with Retry-After rather than a stream the UI could mistake for a report.
  if (route.intent === "research" && !hasByok(request.headers)) {
    const limit = checkResearchRate(clientIp(request.headers));
    if (!limit.allowed) {
      return apiError(
        429,
        "rate_limited",
        `Research limit reached: ${limit.limit} research runs per hour. Try again in about ${Math.ceil(
          limit.retryAfterSeconds / 60
        )} minute${limit.retryAfterSeconds > 120 ? "s" : ""}, or add your own free key in Settings.`,
        limit.retryAfterSeconds
      );
    }
  }

  return createSSEStream(
    (emit, signal) =>
      runAgent(
        parsed.data,
        {
          providers,
          tavilyKey: keys.tavily,
          runId,
          modelNotes,
        },
        emit,
        signal
      ),
    { signal: request.signal, meta }
  );
}

/** A tiny GET response so accidental browser visits explain the endpoint. */
export async function GET(): Promise<Response> {
  const event: AgentEvent = {
    type: "error",
    chatId: "example-chat",
    runId: "example-run",
    message: "POST an AgentRequest here. This endpoint streams text/event-stream.",
    recoverable: true,
  };
  return Response.json(
    {
      endpoint: "/api/agent",
      method: "POST",
      contentTypes: ["application/json"],
      response: "text/event-stream",
      exampleEvent: event,
    },
    { status: 405 }
  );
}
