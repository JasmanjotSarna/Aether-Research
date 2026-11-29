/**
 * Production stub for the development-only mock stream.
 *
 * Real builds never contain the fabricated fixtures from `mockStream.ts`.
 * `next.config.ts` replaces that module with this stub unless
 * `NEXT_PUBLIC_MOCK=1` was set at build time.
 */

export async function runMockStream(..._args: unknown[]): Promise<void> {
  throw new Error("Mock streaming is disabled in this build.");
}
