import { test, expect } from '@playwright/test';

test('does not send empty placeholder assistant messages to the API', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.clear();
    const conversation = {
      id: 'conv_payload_test',
      title: 'Payload test',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      mode: 'quick',
      status: 'completed',
      isStreaming: false,
      messages: [
        {
          id: 'u1',
          seq: 1,
          role: 'user',
          content: 'Earlier question',
          status: 'done',
          createdAt: Date.now() - 5000,
          updatedAt: Date.now() - 5000,
        },
        {
          id: 'a1',
          seq: 2,
          role: 'assistant',
          content: '',
          status: 'done',
          createdAt: Date.now() - 4000,
          updatedAt: Date.now() - 4000,
        },
      ],
      steps: [],
      sources: [],
      thinkingNotes: [],
      todos: [],
      tools: [],
      reports: [],
      streamingReportMarkdown: '',
    };
    window.localStorage.setItem('aether_conversations_v3', JSON.stringify([conversation]));
    window.localStorage.setItem('aether_active_conversation_id_v2', conversation.id);
  });

  let sent: { messages?: Array<{ role: string; content: string }> } | null = null;
  await page.route('**/api/agent', async (route) => {
    sent = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'internal_error', message: 'stubbed' } }),
    });
  });

  await page.goto('/app');
  const textarea = page.locator('textarea').first();
  await expect(textarea).toBeVisible();
  await textarea.fill('New follow-up');
  await page.getByRole('button', { name: /Send message/i }).click();

  await expect.poll(() => sent !== null).toBe(true);
  expect(sent!.messages!.map((m) => m.content)).toEqual(['Earlier question', 'New follow-up']);
});
