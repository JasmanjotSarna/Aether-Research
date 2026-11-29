import { envKeys, healthSnapshot, resolveKeys } from "@/lib/config";
import { validatedProviders } from "@/lib/llm/models";
import { clientIp, peekResearchRate, rateLimitPerHour } from "@/lib/http/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const keys = resolveKeys(request.headers);
  const base = healthSnapshot(keys);
  const quota = peekResearchRate(clientIp(request.headers));

  let body = base;
  if (keys.groq || keys.openrouter) {
    try {
      const validation = await validatedProviders(keys);
      const first = validation.providers[0]?.model;
      body = {
        ...base,
        ...(first ? { model: first } : {}),
        models: {
          checked: validation.summary.checked,
          ...(validation.summary.groq ? { groq: toHealthCheck(validation.summary.groq) } : {}),
          ...(validation.summary.openrouter
            ? { openrouter: toHealthCheck(validation.summary.openrouter) }
            : {}),
          notes: validation.summary.notes,
        },
        limits: { researchPerHour: rateLimitPerHour(), remaining: quota.remaining },
      };
    } catch {
      // A health check must never fail because validation failed; the base
      // snapshot still reports which keys are configured.
    }
  }

  if (!body.limits) {
    body = {
      ...body,
      limits: { researchPerHour: rateLimitPerHour(), remaining: quota.remaining },
    };
  }

  return Response.json(body, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

function toHealthCheck(check: {
  configured: string[];
  active: string[];
  dropped: string[];
  checked: boolean;
  error?: string;
}) {
  return {
    configured: check.configured,
    active: check.active,
    dropped: check.dropped,
    checked: check.checked,
    ...(check.error ? { note: check.error } : {}),
  };
}
