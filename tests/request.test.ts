import { describe, expect, it } from "vitest";
import { parseAgentRequest } from "@/lib/agent/request";
import { withoutBlankMessages } from "@/lib/agent/messages";

const validBody = () => ({
  chatId: "chat_1",
  messages: [{ role: "user", content: "Write a short briefing on fusion power" }],
  mode: "quick" as const,
  report: null,
  spec: null,
});

describe("agent request validation", () => {
  it("accepts a normal request", () => {
    const result = parseAgentRequest(validBody());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.messages).toHaveLength(1);
  });

  it("drops the UI's empty assistant placeholder instead of failing validation", () => {
    const body = validBody();
    body.messages = [
      { role: "user", content: "First question" },
      { role: "assistant", content: "" }, // pending reply placeholder
      { role: "user", content: "Follow-up question" },
    ];

    const result = parseAgentRequest(body);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.messages).toEqual([
        { role: "user", content: "First question" },
        { role: "user", content: "Follow-up question" },
      ]);
    }
  });

  it("drops whitespace-only messages", () => {
    const body = validBody();
    body.messages = [
      { role: "user", content: "   \n  " },
      { role: "user", content: "Real question" },
    ];

    const result = parseAgentRequest(body);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.messages).toHaveLength(1);
  });

  it("returns a clear 400 when every message is blank", () => {
    const body = validBody();
    body.messages = [{ role: "assistant", content: "" }];

    const result = parseAgentRequest(body);
    expect(result).toEqual({
      ok: false,
      message: "No message content to send. Type a message and try again.",
      status: 400,
    });
  });

  it("still rejects messages whose content is not a string", () => {
    const result = parseAgentRequest({
      ...validBody(),
      messages: [{ role: "user", content: 42 }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("messages.0.content");
  });

  it("keeps non-blank messages intact in the shared helper", () => {
    const messages = [
      { role: "user" as const, content: "one" },
      { role: "assistant" as const, content: "" },
      { role: "user" as const, content: "two" },
    ];
    expect(withoutBlankMessages(messages)).toEqual([messages[0], messages[2]]);
  });
});
