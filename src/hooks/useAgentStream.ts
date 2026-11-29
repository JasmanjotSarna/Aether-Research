'use client';

import { useState, useRef, useCallback } from 'react';
import {
  AgentEvent,
  AgentRequest,
  ToolName,
  ToolStatus,
} from '@/lib/contract';
import { withoutBlankMessages } from '@/lib/agent/messages';

export interface LiveTool {
  id: string;
  name: ToolName;
  input: string;
  status: ToolStatus;
  summary?: string;
}

export type StreamEventHandler = (chatId: string, event: AgentEvent) => void;

interface StreamOptions {
  onEvent?: StreamEventHandler;
}

export function useAgentStream(options: StreamOptions = {}) {
  // Map of active AbortControllers keyed strictly by chatId
  const controllersMap = useRef<Map<string, AbortController>>(new Map());
  const watchdogsMap = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const [streamingChatIds, setStreamingChatIds] = useState<Set<string>>(new Set());

  const setChatStreaming = useCallback((chatId: string, isStreaming: boolean) => {
    setStreamingChatIds((prev) => {
      const next = new Set(prev);
      if (isStreaming) {
        next.add(chatId);
      } else {
        next.delete(chatId);
      }
      return next;
    });
  }, []);

  const clearWatchdog = useCallback((chatId: string) => {
    const existing = watchdogsMap.current.get(chatId);
    if (existing) {
      clearTimeout(existing);
      watchdogsMap.current.delete(chatId);
    }
  }, []);

  const resetWatchdog = useCallback(
    (chatId: string, dispatch: StreamEventHandler) => {
      clearWatchdog(chatId);

      // 30 seconds default watchdog, or configurable via window.__WATCHDOG_TIMEOUT_MS__ for automated testing
      let timeoutMs = 30_000;
      if (typeof window !== 'undefined' && (window as any).__WATCHDOG_TIMEOUT_MS__) {
        timeoutMs = Number((window as any).__WATCHDOG_TIMEOUT_MS__);
      }

      const timer = setTimeout(() => {
        console.warn(`Watchdog: No SSE event or heartbeat received for chat ${chatId} within ${timeoutMs}ms.`);
        const controller = controllersMap.current.get(chatId);
        if (controller) {
          controller.abort();
          controllersMap.current.delete(chatId);
        }
        setChatStreaming(chatId, false);
        clearWatchdog(chatId);

        // Emit error event to mark message as error with "Connection lost. Retry"
        dispatch(chatId, {
          type: 'error',
          chatId,
          runId: '',
          message: 'Connection lost. Retry',
          recoverable: true,
        });
      }, timeoutMs);

      watchdogsMap.current.set(chatId, timer);
    },
    [clearWatchdog, setChatStreaming]
  );

  const isChatStreaming = useCallback(
    (chatId?: string | null) => {
      if (!chatId) return streamingChatIds.size > 0;
      return streamingChatIds.has(chatId);
    },
    [streamingChatIds]
  );

  const stopStream = useCallback(
    (chatId: string) => {
      clearWatchdog(chatId);
      const controller = controllersMap.current.get(chatId);
      if (controller) {
        controller.abort();
        controllersMap.current.delete(chatId);
      }
      setChatStreaming(chatId, false);
    },
    [clearWatchdog, setChatStreaming]
  );

  const stopAllStreams = useCallback(() => {
    watchdogsMap.current.forEach((t) => clearTimeout(t));
    watchdogsMap.current.clear();
    controllersMap.current.forEach((controller) => controller.abort());
    controllersMap.current.clear();
    setStreamingChatIds(new Set());
  }, []);

  const startStream = useCallback(
    async (
      chatId: string,
      req: Omit<AgentRequest, 'chatId'> & { chatId?: string },
      customHeaders: Record<string, string> = {}
    ) => {
      // Abort any existing stream for this exact chatId
      const existingController = controllersMap.current.get(chatId);
      if (existingController) {
        existingController.abort();
      }
      clearWatchdog(chatId);

      const controller = new AbortController();
      controllersMap.current.set(chatId, controller);
      setChatStreaming(chatId, true);

      const requestPayload: AgentRequest = {
        ...req,
        chatId,
        // Pending assistant placeholders have empty content; the API rejects
        // those, and they carry no information for the model anyway.
        messages: withoutBlankMessages(req.messages),
      };

      const dispatch: StreamEventHandler = (targetChatId, event) => {
        // Drop events that do not match the target chatId
        if (event.chatId && event.chatId !== targetChatId) return;
        // Reset watchdog on every received event
        if (event.type !== 'done' && event.type !== 'error') {
          resetWatchdog(targetChatId, dispatch);
        } else {
          clearWatchdog(targetChatId);
        }
        options.onEvent?.(targetChatId, event);
      };

      // Arm watchdog right at the start of connection
      resetWatchdog(chatId, dispatch);

      // Mock mode is opt-in: a browser test can enable it per page by setting
      // window.process.env.NEXT_PUBLIC_MOCK before hydration. Otherwise real
      // requests go to /api/agent (including tests that intercept that route).
      const runtimeMock =
        typeof window !== 'undefined' &&
        (window as any).process?.env?.NEXT_PUBLIC_MOCK === '1';
      if (process.env.NEXT_PUBLIC_MOCK === '1' || runtimeMock) {
        try {
          const { runMockStream } = await import('@/dev/mockStream');
          await runMockStream(chatId, requestPayload, controller.signal, dispatch, resetWatchdog, clearWatchdog);
        } catch (err: any) {
          clearWatchdog(chatId);
          if (err.name !== 'AbortError') {
            dispatch(chatId, {
              type: 'error',
              chatId,
              runId: '',
              message: err.message || 'Mock stream error',
              recoverable: true,
            });
          }
        } finally {
          clearWatchdog(chatId);
          controllersMap.current.delete(chatId);
          setChatStreaming(chatId, false);
        }
        return;
      }

      try {
        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...customHeaders,
          },
          body: JSON.stringify(requestPayload),
          signal: controller.signal,
        });

        if (!res.ok) {
          clearWatchdog(chatId);
          let payload: any = null;
          try {
            payload = await res.json();
          } catch {
            try {
              const text = await res.text();
              payload = { error: { message: text } };
            } catch {
              // ignore
            }
          }

          const envelope =
            payload && typeof payload.error === 'object' && payload.error !== null
              ? payload.error
              : null;
          const serverMessage =
            (typeof envelope?.message === 'string' && envelope.message) ||
            (typeof payload?.error === 'string' && payload.error) ||
            (typeof payload?.message === 'string' && payload.message) ||
            '';

          let errorMessage = '';
          if (res.status === 429) {
            const n = envelope?.limit ?? payload?.limit ?? 6;
            const seconds =
              envelope?.retryAfterSeconds ??
              payload?.retryAfterSeconds ??
              Number(res.headers.get('retry-after'));
            const x =
              envelope?.retryAfterMinutes ??
              payload?.retryAfterMinutes ??
              (Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : 10);

            if (serverMessage && serverMessage.startsWith('Research limit reached')) {
              errorMessage = serverMessage;
            } else {
              errorMessage = `Research limit reached (${n} per hour). Try again in ${x} minutes or add your own free key in Settings`;
            }
          } else if (res.status >= 500 && res.status < 600) {
            errorMessage = `The research server had a problem (${res.status})`;
          } else {
            errorMessage = serverMessage || `Request failed with status ${res.status}`;
          }

          dispatch(chatId, {
            type: 'error',
            chatId,
            runId: '',
            message: errorMessage,
            recoverable: true,
          });
          return;
        }

        if (!res.body) {
          throw new Error('Response body is null');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let receivedDone = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          resetWatchdog(chatId, dispatch);

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data:')) {
              const jsonStr = trimmed.slice(5).trim();
              if (jsonStr === '[DONE]') {
                receivedDone = true;
                clearWatchdog(chatId);
                dispatch(chatId, { type: 'done', chatId, runId: '' });
                continue;
              }
              try {
                const event: AgentEvent = JSON.parse(jsonStr);
                if (event.type === 'done' || event.type === 'error') {
                  receivedDone = true;
                  clearWatchdog(chatId);
                }
                dispatch(chatId, event);
              } catch (parseError) {
                console.warn('Failed to parse SSE JSON chunk:', jsonStr, parseError);
              }
            }
          }
        }

        // Stream closed: if done event was never emitted, finalize the stream cleanly
        if (!receivedDone) {
          clearWatchdog(chatId);
          dispatch(chatId, { type: 'done', chatId, runId: '' });
        }
      } catch (err: any) {
        clearWatchdog(chatId);
        if (err.name === 'AbortError') {
          console.log(`Stream for chat ${chatId} stopped by user.`);
        } else {
          // network failure → "Can't reach the server"
          dispatch(chatId, {
            type: 'error',
            chatId,
            runId: '',
            message: "Can't reach the server",
            recoverable: true,
          });
        }
      } finally {
        clearWatchdog(chatId);
        controllersMap.current.delete(chatId);
        setChatStreaming(chatId, false);
      }
    },
    [clearWatchdog, options, resetWatchdog, setChatStreaming]
  );

  return {
    startStream,
    stopStream,
    stopAllStreams,
    isChatStreaming,
    streamingChatIds,
  };
}
