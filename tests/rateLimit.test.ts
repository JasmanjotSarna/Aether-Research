import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkResearchRate,
  clientIp,
  DEFAULT_RATE_LIMIT_PER_HOUR,
  peekResearchRate,
  rateLimitPerHour,
  resetRateLimit,
} from "@/lib/http/rateLimit";

const ORIGINAL_LIMIT = process.env.RATE_LIMIT_PER_HOUR;

function useLimit(value: string | undefined): void {
  if (value === undefined) delete process.env.RATE_LIMIT_PER_HOUR;
  else process.env.RATE_LIMIT_PER_HOUR = value;
  resetRateLimit();
}

describe("research rate limit", () => {
  beforeEach(() => useLimit(undefined));
  afterEach(() => useLimit(ORIGINAL_LIMIT));

  it("defaults to 20 runs per IP per hour and rejects the 21st", () => {
    expect(DEFAULT_RATE_LIMIT_PER_HOUR).toBe(20);
    expect(rateLimitPerHour()).toBe(20);

    const start = 1_700_000_000_000;
    for (let index = 0; index < 20; index++) {
      expect(checkResearchRate("203.0.113.7", start + index).allowed).toBe(true);
    }
    const blocked = checkResearchRate("203.0.113.7", start + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(20);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("reads RATE_LIMIT_PER_HOUR and clamps bad values", () => {
    useLimit("3");
    expect(rateLimitPerHour()).toBe(3);
    const start = 1_700_000_000_000;
    for (let index = 0; index < 3; index++) {
      expect(checkResearchRate("198.51.100.9", start + index).allowed).toBe(true);
    }
    expect(checkResearchRate("198.51.100.9", start + 10).allowed).toBe(false);

    useLimit("0");
    expect(rateLimitPerHour()).toBe(1);
    useLimit("-5");
    expect(rateLimitPerHour()).toBe(1);
    useLimit("not-a-number");
    expect(rateLimitPerHour()).toBe(20);
    useLimit("999999");
    expect(rateLimitPerHour()).toBe(1000);
  });

  it("peeks at remaining runs without consuming one", () => {
    const start = 1_700_000_000_000;
    expect(peekResearchRate("192.0.2.55", start).remaining).toBe(20);
    checkResearchRate("192.0.2.55", start);
    checkResearchRate("192.0.2.55", start + 1);
    expect(peekResearchRate("192.0.2.55", start + 2).remaining).toBe(18);
    // Peeking repeatedly must not drain the bucket.
    expect(peekResearchRate("192.0.2.55", start + 3).remaining).toBe(18);
    expect(peekResearchRate("192.0.2.55", start + 4).allowed).toBe(true);
  });

  it("tracks IPs independently", () => {
    const start = 1_700_000_000_000;
    for (let index = 0; index < 20; index++) checkResearchRate("198.51.100.1", start);
    expect(checkResearchRate("198.51.100.1", start).allowed).toBe(false);
    expect(checkResearchRate("198.51.100.2", start).allowed).toBe(true);
  });

  it("expires entries after the window", () => {
    const start = 1_700_000_000_000;
    for (let index = 0; index < 20; index++) checkResearchRate("192.0.2.4", start);
    expect(checkResearchRate("192.0.2.4", start + 60 * 60 * 1000 + 1).allowed).toBe(true);
  });

  it("reads the first forwarded IP safely", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(clientIp(headers)).toBe("203.0.113.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
