/**
 * Conversation messages that are safe to send to the agent.
 *
 * The UI keeps a pending assistant message with empty content in each chat
 * while a reply is streaming. That placeholder is display-only: the API
 * rejects empty content, and sending it also wastes prompt budget. Stripping
 * blank messages here fixes every caller in one place.
 */

export function isBlankMessage(message: unknown): boolean {
  if (typeof message !== "object" || message === null) return false;
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" && content.trim().length === 0;
}

export function withoutBlankMessages<T>(messages: readonly T[]): T[] {
  return messages.filter((message) => !isBlankMessage(message));
}
