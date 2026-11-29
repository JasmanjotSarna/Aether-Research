import { parsePdfRequest } from "@/lib/agent/request";
import { pdfFilename, renderReportPdfWithMeta } from "@/lib/pdf/render";
import { apiError, codeForStatus } from "@/lib/http/error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 1_500_000;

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

  const parsed = parsePdfRequest(body);
  if (!parsed.ok) {
    return apiError(parsed.status, codeForStatus(parsed.status), parsed.message);
  }

  try {
    const rendered = await renderReportPdfWithMeta(parsed.data);
    const filename = pdfFilename(parsed.data.title);

    return new Response(rendered.bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(rendered.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-Pdf-Pages": String(rendered.pages),
        "X-Pdf-Content-Pages": String(rendered.contentPages),
        "X-Pdf-Body-Words": String(rendered.inspection.bodyWords),
        "X-Pdf-Missing-Sections": String(rendered.inspection.missingHeadings.length),
        "X-Pdf-Empty-Pages": String(rendered.inspection.emptyPages.length),
        "X-Pdf-Valid": rendered.inspection.loadable && rendered.inspection.hasContentStreams ? "true" : "false",
        "X-Pdf-Target-Pages": String(parsed.data.pages ?? ""),
        "X-Pdf-On-Target": rendered.onTarget ? "true" : "false",
      },
    });
  } catch (error) {
    const detail =
      process.env.NODE_ENV === "development" && error instanceof Error
        ? ` ${error.message}`
        : "";
    return apiError(
      500,
      "internal_error",
      `The PDF could not be generated. Check the report markdown and try again.${detail}`,
      undefined,
      error
    );
  }
}
