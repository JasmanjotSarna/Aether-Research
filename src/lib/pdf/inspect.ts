/**
 * Inspect the *actual* exported PDF.
 *
 * The renderer is the authority for pagination, but a page count alone is not
 * enough: a document can hit the target with blank pages, missing sections or
 * broken citation text. This module loads the finished bytes, extracts the
 * text from each page's content streams (the renderer uses the standard
 * Helvetica fonts, so literal strings are readable), and reports what is
 * really in the file.
 *
 * pdf-lib has no high-level text extractor; the small parser below understands
 * the text-showing operators the renderer emits (`Tj`, `TJ`, `'`, `"`) and the
 * positioning operators that separate lines (`Td`, `TD`, `T*`, `Tm`, `ET`).
 */

import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from "pdf-lib";
import type { PdfRequest, Source } from "../contract";
import { checkCitations } from "../quality";
import { proseWords } from "../research/synthesis";

export interface PdfInspection {
  /** The document loads as a valid PDF. */
  loadable: boolean;
  pages: number;
  /** Extracted text for the whole document. */
  text: string;
  /** Extracted text between the Abstract and the References heading. */
  bodyText: string;
  /** Word count of the extracted body (includes headings). */
  bodyWords: number;
  /** H2 headings found in the source markdown. */
  expectedHeadings: string[];
  /** Headings that could not be found in the extracted text. */
  missingHeadings: string[];
  /** Pages whose extracted text is effectively empty. */
  emptyPages: number[];
  /** Every page has a readable content stream. */
  hasContentStreams: boolean;
  hasReferences: boolean;
  hasResearchLog: boolean;
  hasTable: boolean;
  /** Number of distinct source ids that appear in the reference list. */
  referenceEntries: number;
  citationIds: string[];
  invalidCitations: string[];
  /** Deterministic citation audit over the source markdown. */
  qualityScore: number;
}

type Operand =
  | { kind: "string"; value: string }
  | { kind: "number"; value: number }
  | { kind: "name"; value: string }
  | { kind: "array"; value: Operand[] }
  | { kind: "op"; value: string };

function isWhitespace(char: string): boolean {
  return char === " " || char === "\n" || char === "\r" || char === "\t" || char === "\f" || char === "\0";
}

function isDelimiter(char: string): boolean {
  return char === "(" || char === ")" || char === "<" || char === ">" || char === "[" || char === "]" ||
    char === "{" || char === "}" || char === "/" || char === "%";
}

function readLiteralString(source: string, start: number): { value: string; next: number } {
  let index = start + 1;
  let depth = 1;
  let value = "";
  while (index < source.length) {
    const char = source[index] ?? "";
    if (char === "\\") {
      const next = source[index + 1] ?? "";
      index += 2;
      if (next === "n") value += "\n";
      else if (next === "r") value += "\r";
      else if (next === "t") value += "\t";
      else if (next === "b") value += "\b";
      else if (next === "f") value += "\f";
      else if (next === "(" || next === ")" || next === "\\") value += next;
      else if (next === "\n") {
        // Line continuation: emit nothing.
      } else if (/[0-7]/.test(next)) {
        let octal = next;
        for (let extra = 0; extra < 2; extra += 1) {
          const digit = source[index] ?? "";
          if (!/[0-7]/.test(digit)) break;
          octal += digit;
          index += 1;
        }
        value += String.fromCharCode(parseInt(octal, 8));
      } else {
        value += next;
      }
      continue;
    }
    if (char === "(") {
      depth += 1;
      value += char;
      index += 1;
      continue;
    }
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return { value, next: index + 1 };
      value += char;
      index += 1;
      continue;
    }
    value += char;
    index += 1;
  }
  return { value, next: index };
}

function readHexString(source: string, start: number): { value: string; next: number } {
  const end = source.indexOf(">", start + 1);
  const raw = source.slice(start + 1, end === -1 ? source.length : end).replace(/\s+/g, "");
  let value = "";
  for (let index = 0; index + 1 < raw.length; index += 2) {
    value += String.fromCharCode(parseInt(raw.slice(index, index + 2), 16));
  }
  return { value, next: end === -1 ? source.length : end + 1 };
}

export function parseContentStream(source: string): string {
  const output: string[] = [];
  let operands: Operand[] = [];

  const emit = (text: string) => {
    if (!text) return;
    output.push(text);
  };

  const newline = () => {
    if (output.length === 0) return;
    const last = output[output.length - 1] ?? "";
    if (!last.endsWith(" ")) output.push(" ");
  };

  const handleOperator = (operator: string) => {
    switch (operator) {
      case "Tj": {
        const operand = operands[operands.length - 1];
        if (operand?.kind === "string") emit(operand.value);
        break;
      }
      case "TJ": {
        const operand = operands[operands.length - 1];
        if (operand?.kind === "array") {
          for (const item of operand.value) {
            if (item.kind === "string") emit(item.value);
            else if (item.kind === "number" && item.value < -120) emit(" ");
          }
        }
        break;
      }
      case "'":
      case '"': {
        const last = [...operands].reverse().find((item) => item.kind === "string");
        if (last?.kind === "string") emit(last.value);
        newline();
        break;
      }
      case "Td":
      case "TD": {
        const y = operands.filter((item) => item.kind === "number").pop();
        newline();
        if (y && y.kind === "number" && y.value !== 0) output.push("\n");
        break;
      }
      case "T*":
      case "Tm":
      case "ET":
      case "BT":
        newline();
        break;
      default:
        break;
    }
    operands = [];
  };

  let index = 0;
  while (index < source.length) {
    const char = source[index] ?? "";

    if (isWhitespace(char)) {
      index += 1;
      continue;
    }
    if (char === "%") {
      const newlineAt = source.indexOf("\n", index);
      index = newlineAt === -1 ? source.length : newlineAt + 1;
      continue;
    }
    if (char === "(") {
      const parsed = readLiteralString(source, index);
      operands.push({ kind: "string", value: parsed.value });
      index = parsed.next;
      continue;
    }
    if (char === "<" && source[index + 1] !== "<") {
      const parsed = readHexString(source, index);
      operands.push({ kind: "string", value: parsed.value });
      index = parsed.next;
      continue;
    }
    if (char === "[") {
      const array: Operand[] = [];
      let cursor = index + 1;
      while (cursor < source.length) {
        const inner = source[cursor] ?? "";
        if (isWhitespace(inner)) {
          cursor += 1;
          continue;
        }
        if (inner === "]") {
          cursor += 1;
          break;
        }
        if (inner === "(") {
          const parsed = readLiteralString(source, cursor);
          array.push({ kind: "string", value: parsed.value });
          cursor = parsed.next;
          continue;
        }
        if (inner === "<" && source[cursor + 1] !== "<") {
          const parsed = readHexString(source, cursor);
          array.push({ kind: "string", value: parsed.value });
          cursor = parsed.next;
          continue;
        }
        const number = source.slice(cursor).match(/^[-+]?(?:\d+\.?\d*|\.\d+)/);
        if (number) {
          array.push({ kind: "number", value: Number(number[0]) });
          cursor += number[0].length;
          continue;
        }
        cursor += 1;
      }
      operands.push({ kind: "array", value: array });
      index = cursor;
      continue;
    }
    if (char === "/") {
      let cursor = index + 1;
      let name = "";
      while (cursor < source.length) {
        const inner = source[cursor] ?? "";
        if (isWhitespace(inner) || isDelimiter(inner)) break;
        name += inner;
        cursor += 1;
      }
      operands.push({ kind: "name", value: name });
      index = cursor;
      continue;
    }
    const number = source.slice(index).match(/^[-+]?(?:\d+\.?\d*|\.\d+)/);
    if (number) {
      operands.push({ kind: "number", value: Number(number[0]) });
      index += number[0].length;
      continue;
    }
    if (/[A-Za-z'"*]/.test(char)) {
      let cursor = index;
      let operator = "";
      while (cursor < source.length) {
        const inner = source[cursor] ?? "";
        if (isWhitespace(inner) || isDelimiter(inner)) break;
        operator += inner;
        cursor += 1;
      }
      if (operator) handleOperator(operator);
      index = cursor;
      continue;
    }
    index += 1;
  }

  // Normalise spacing without destroying paragraph boundaries.
  return output
    .join("")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function streamBytes(stream: PDFRawStream): string {
  try {
    return Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  } catch {
    return "";
  }
}

function pageText(doc: PDFDocument, page: ReturnType<PDFDocument["getPages"]>[number]): string {
  const contents = page.node.get(PDFName.of("Contents"));
  if (!contents) return "";
  const resolved = contents instanceof PDFRef ? doc.context.lookup(contents) : contents;
  const streams: PDFRawStream[] = [];
  if (resolved instanceof PDFArray) {
    for (const entry of resolved.asArray()) {
      const value = entry instanceof PDFRef ? doc.context.lookup(entry) : entry;
      if (value instanceof PDFRawStream) streams.push(value);
    }
  } else if (resolved instanceof PDFRawStream) {
    streams.push(resolved);
  }
  return streams.map((stream) => parseContentStream(streamBytes(stream))).join("\n");
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/^\s*\d+(?:\.\d+)*[.)]?\s*/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headingNames(markdown: string): string[] {
  const headings: string[] = [];
  for (const match of markdown.matchAll(/^##\s+(.+?)\s*$/gm)) {
    const heading = (match[1] ?? "").replace(/\[[^\]]*\]/g, "").trim();
    if (heading) headings.push(heading);
  }
  return headings;
}

function bodySlice(text: string): string {
  const start = text.search(/\bAbstract\b/i);
  const reference = text.search(/\bReferences\b/i);
  if (start === -1) return text;
  return text.slice(start, reference > start ? reference : undefined);
}

function referenceSlice(text: string): string {
  const reference = text.search(/\bReferences\b/i);
  return reference === -1 ? "" : text.slice(reference);
}

function scannedTable(markdown: string): string | undefined {
  const line = markdown
    .split(/\r?\n/)
    .find((entry) => /^\s*\|.+\|\s*$/.test(entry) && !/^\s*\|[\s:|-]+\|\s*$/.test(entry));
  if (!line) return undefined;
  const cell = line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|")[0] ?? "";
  const cleaned = cell.replace(/\[[^\]]*\]/g, "").replace(/[*_`]/g, "").trim();
  return cleaned.length >= 2 ? cleaned : undefined;
}

/** Inspect the rendered bytes and the request they came from. */
export async function inspectPdf(bytes: Uint8Array, request: PdfRequest): Promise<PdfInspection> {
  let doc: PDFDocument | null = null;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  } catch {
    return {
      loadable: false,
      pages: 0,
      text: "",
      bodyText: "",
      bodyWords: 0,
      expectedHeadings: headingNames(request.markdown),
      missingHeadings: headingNames(request.markdown),
      emptyPages: [],
      hasContentStreams: false,
      hasReferences: false,
      hasResearchLog: false,
      hasTable: false,
      referenceEntries: 0,
      citationIds: [],
      invalidCitations: [],
      qualityScore: 0,
    };
  }

  const pages = doc.getPages();
  const pageTexts: string[] = [];
  let hasContentStreams = true;
  for (const page of pages) {
    const text = pageText(doc, page);
    pageTexts.push(text);
    if (!text.trim()) hasContentStreams = false;
  }

  const text = pageTexts.join("\n\n");
  const bodyText = bodySlice(text);
  const referenceText = referenceSlice(text);
  const expectedHeadings = headingNames(request.markdown);
  const normalisedText = normalise(text);
  const missingHeadings = expectedHeadings.filter(
    (heading) => !normalisedText.includes(normalise(heading))
  );

  const emptyPages = pageTexts
    .map((value, index) => {
      const withoutChrome = value
        .replace(/Aether Research/gi, "")
        .replace(/Page \d+ of \d+/gi, "")
        .trim();
      return withoutChrome.length < 40 ? index + 1 : 0;
    })
    .filter((index) => index > 0);

  const citationIds = Array.from(
    new Set(
      Array.from(text.matchAll(/\[(S\d+)\]/g))
        .map((match) => match[1])
        .filter((value): value is string => Boolean(value))
    )
  );
  const validIds = new Set(request.sources.map((source) => source.id));
  const invalidCitations = citationIds.filter((id) => !validIds.has(id));
  const referenceEntries = request.sources.filter((source) =>
    normalise(referenceText).includes(normalise(source.title))
  ).length;

  const tableCell = scannedTable(request.markdown);
  const quality = checkCitations(request.markdown, request.sources);

  return {
    loadable: true,
    pages: pages.length,
    text,
    bodyText,
    bodyWords: proseWords(bodyText),
    expectedHeadings,
    missingHeadings,
    emptyPages,
    hasContentStreams,
    hasReferences: /\bReferences\b/i.test(text),
    hasResearchLog: /Research log/i.test(text),
    hasTable: tableCell ? normalise(text).includes(normalise(tableCell)) : true,
    referenceEntries,
    citationIds,
    invalidCitations,
    qualityScore: quality.score,
  };
}

/** How far a rendered page count is from the requested target. */
export function pageTolerance(target: number | undefined): number {
  return target && target > 0 ? 1 : 0;
}

export function withinRenderedTolerance(
  actual: number,
  target: number | undefined,
  tolerance = pageTolerance(target)
): boolean {
  if (!target) return true;
  return Math.abs(actual - target) <= tolerance;
}

/** Collection of source ids actually printed in the reference list. */
export function missingReferenceEntries(
  inspection: PdfInspection,
  sources: Source[]
): string[] {
  return sources
    .filter((source) => !inspection.text.includes(`[${source.id}]`))
    .map((source) => source.id);
}
