import { test, expect } from '@playwright/test';

test.describe('Error Handling, Honest Non-OK Responses & Approval Action', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
  });

  test('1. HTTP 429 produces honest rate limit error, Retry button, and no paper', async ({ page }) => {
    await page.route('**/api/agent', async (route) => {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Research limit reached (6 per hour). Try again in 10 minutes or add your own free key in Settings',
          limit: 6,
          retryAfterMinutes: 10,
        }),
      });
    });

    await page.goto('/app');
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible();

    // Type query and submit
    await textarea.click();
    await textarea.fill('Investigating cryogenic qubit coherence lifetimes');
    const sendBtn = page.locator('button[title*="Send message"]');
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();

    // Verify error card is displayed with the exact 429 message
    const errorNotice = page.locator('text=Research limit reached (6 per hour)');
    await expect(errorNotice).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Try again in 10 minutes or add your own free key in Settings')).toBeVisible();

    // Verify Retry button is visible
    const retryBtn = page.getByRole('button', { name: /Retry/i });
    await expect(retryBtn).toBeVisible();

    // Assert NO paper is rendered
    await expect(page.locator('article')).toHaveCount(0);
    await expect(page.locator('text=Executive Abstract')).toHaveCount(0);
  });

  test('2. HTTP 500 server error produces clear error message, Retry button, and no paper', async ({ page }) => {
    await page.route('**/api/agent', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Internal Server Error',
        }),
      });
    });

    await page.goto('/app');
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible();

    await textarea.click();
    await textarea.fill('Quantum error correction thresholds under surface codes');
    const sendBtn = page.locator('button[title*="Send message"]');
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();

    // Verify error card is displayed with 5xx message
    const errorNotice = page.locator('text=The research server had a problem (500)');
    await expect(errorNotice).toBeVisible({ timeout: 10000 });

    // Verify Retry button is visible
    const retryBtn = page.getByRole('button', { name: /Retry/i });
    await expect(retryBtn).toBeVisible();

    // Assert NO paper is rendered
    await expect(page.locator('article')).toHaveCount(0);
    await expect(page.locator('text=Executive Abstract')).toHaveCount(0);
  });

  test('3. Dropped network connection produces "Can\'t reach the server", Retry button, and no paper', async ({ page }) => {
    await page.route('**/api/agent', async (route) => {
      await route.abort('failed');
    });

    await page.goto('/app');
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible();

    await textarea.click();
    await textarea.fill('Evaluating multi-agent consensus protocols');
    const sendBtn = page.locator('button[title*="Send message"]');
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();

    // Verify error card is displayed with network failure message
    const errorNotice = page.locator("text=Can't reach the server");
    await expect(errorNotice).toBeVisible({ timeout: 10000 });

    // Verify Retry button is visible
    const retryBtn = page.getByRole('button', { name: /Retry/i });
    await expect(retryBtn).toBeVisible();

    // Assert NO paper is rendered
    await expect(page.locator('article')).toHaveCount(0);
    await expect(page.locator('text=Executive Abstract')).toHaveCount(0);
  });

  test('4. Approval sends { spec, action: "approve" } and renders "Approved ✓" chip in thread', async ({ page }) => {
    let approvalPayloadReceived: any = null;

    const mockSpec = {
      topic: 'Solid-State Battery Electrolytes',
      mode: 'standard',
      pages: 6,
      audience: 'Battery Materials Engineers',
      purpose: 'Technical Literature Review',
      tone: 'Rigorous Academic',
      citationStyle: 'numbered',
      language: 'English',
      outline: [
        { heading: 'Abstract & Key Findings', pages: 1 },
        { heading: 'Electrolyte Microstructure', pages: 2 },
        { heading: 'Ionic Conductivity Benchmarks', pages: 2 },
        { heading: 'Conclusion & Next Steps', pages: 1 },
      ],
    };

    await page.route('**/api/agent', async (route) => {
      const postData = route.request().postDataJSON();

      if (postData.action === 'approve') {
        approvalPayloadReceived = postData;
        // Stream back a simple done event
        await route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          body: `data: ${JSON.stringify({ type: 'step', id: 'write', status: 'done', title: 'Running Approved Plan', detail: 'Researching ' + postData.spec.topic })}\n\ndata: ${JSON.stringify({ type: 'done' })}\n\n`,
        });
        return;
      }

      // Initial request: return proposal
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ type: 'intent', intent: 'proposal' })}\n\ndata: ${JSON.stringify({ type: 'proposal', spec: mockSpec, summary: 'Proposed 6-page research on Solid-State Battery Electrolytes' })}\n\ndata: ${JSON.stringify({ type: 'done' })}\n\n`,
      });
    });

    await page.goto('/app');
    const textarea = page.locator('textarea').first();
    await expect(textarea).toBeVisible();

    await textarea.click();
    await textarea.fill('Solid-State Battery Electrolytes');
    const sendBtn = page.locator('button[title*="Send message"]');
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();

    // Wait for proposal card to appear
    const approveBtn = page.getByRole('button', { name: /Approve Blueprint/i });
    await expect(approveBtn).toBeVisible({ timeout: 10000 });

    // Click Approve Blueprint
    await approveBtn.click();

    // Verify the thread shows a small "Approved ✓" chip
    const approvalChip = page.locator('[data-testid="approval-chip"]');
    await expect(approvalChip).toBeVisible({ timeout: 5000 });
    await expect(approvalChip).toContainText('Approved ✓');

    // Assert that the free-text sentence "Approved research blueprint and outline." is NOT shown as a user bubble
    await expect(page.locator('text=Approved research blueprint and outline.')).toHaveCount(0);

    // Verify the POST payload sent to the backend had action: "approve" and spec
    expect(approvalPayloadReceived).not.toBeNull();
    expect(approvalPayloadReceived.action).toBe('approve');
    expect(approvalPayloadReceived.spec).toBeDefined();
    expect(approvalPayloadReceived.spec.topic).toBe('Solid-State Battery Electrolytes');
  });
});
