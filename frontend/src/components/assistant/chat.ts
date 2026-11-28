import React from "react";

/**
 * The Assistant's chat state and its client for the Go route
 * (/api/go-data/assistant/chat, core/react_ui_backend/core_assistant.go).
 *
 * The route answers in the AI SDK "UI message stream" format (server-sent events
 * of JSON chunks), and the conversation is kept in the same UI message shape, so
 * the AI SDK's `useChat` and the AI Elements components can replace this file
 * and the components next to it later without a server change. Only the chunks
 * the server sends are handled here.
 */

export type AudioRef = {
  id: string;
  url: string;
  mime: string;
  seconds: number;
  bytes: number;
  /** The Outputs history folder the clip was saved to, once it was. */
  history?: string;
};
export type ToolOutput = { text: string; isError?: boolean; audio?: AudioRef[] };

export type TextPart = { type: "text"; text: string };
export type ToolPart = {
  type: "dynamic-tool";
  toolName: string;
  toolCallId: string;
  state: "input-available" | "output-available" | "output-error";
  input: unknown;
  output?: ToolOutput;
  errorText?: string;
};
export type Part = TextPart | ToolPart;
export type ChatMessage = { id: string; role: "user" | "assistant"; parts: Part[] };

type Chunk = {
  type: string;
  id?: string;
  messageId?: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  output?: ToolOutput;
  errorText?: string;
};

const readError = async (response: Response): Promise<string> => {
  const text = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.error === "string") return parsed.error;
  } catch {
    // not JSON
  }
  return text || `${response.status} ${response.statusText}`;
};

/** POSTs the conversation and calls onChunk for every chunk of the answer. */
export const streamChat = async (
  messages: ChatMessage[],
  signal: AbortSignal,
  onChunk: (chunk: Chunk) => void
): Promise<void> => {
  const response = await fetch("/api/go-data/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal,
  });
  if (!response.ok || !response.body) throw new Error(await readError(response));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handle = (event: string) => {
    for (const line of event.split("\n")) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        onChunk(JSON.parse(data));
      } catch {
        // a chunk that is not JSON is ignored
      }
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    let split = buffer.indexOf("\n\n");
    while (split >= 0) {
      handle(buffer.slice(0, split));
      buffer = buffer.slice(split + 2);
      split = buffer.indexOf("\n\n");
    }
    if (done) {
      handle(buffer);
      return;
    }
  }
};

/** Applies one chunk to the assistant message being built. */
export const applyChunk = (message: ChatMessage, chunk: Chunk): ChatMessage => {
  const parts = message.parts.slice();
  switch (chunk.type) {
    case "text-start":
      parts.push({ type: "text", text: "" });
      break;
    case "text-delta": {
      const last = parts[parts.length - 1];
      if (last?.type === "text") parts[parts.length - 1] = { ...last, text: last.text + (chunk.delta ?? "") };
      else parts.push({ type: "text", text: chunk.delta ?? "" });
      break;
    }
    case "tool-input-available":
      parts.push({
        type: "dynamic-tool",
        toolName: chunk.toolName ?? "tool",
        toolCallId: chunk.toolCallId ?? "",
        state: "input-available",
        input: chunk.input,
      });
      break;
    case "tool-output-available": {
      const at = parts.findIndex((p) => p.type === "dynamic-tool" && p.toolCallId === chunk.toolCallId);
      if (at >= 0) {
        const p = parts[at] as ToolPart;
        parts[at] = { ...p, state: "output-available", output: chunk.output };
      }
      break;
    }
    default:
      return message;
  }
  return { ...message, parts };
};

const STORAGE_KEY = "tts-webui-assistant-chat-v1";
const MAX_STORED = 200;

const load = (): ChatMessage[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const save = (messages: ChatMessage[]) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED)));
  } catch {
    // storage full or blocked: the chat still works, it is just not remembered
  }
};

let counter = 0;
const newId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

export type ChatStatus = "ready" | "submitted" | "streaming";

/** The conversation, remembered in this browser. One chat; "new chat" starts over. */
export const useAssistantChat = () => {
  const [messages, setMessages] = React.useState<ChatMessage[]>(load);
  const [status, setStatus] = React.useState<ChatStatus>("ready");
  const [error, setError] = React.useState("");
  const abort = React.useRef<AbortController | null>(null);
  const latest = React.useRef(messages);
  latest.current = messages;

  const stop = React.useCallback(() => abort.current?.abort(), []);

  const send = React.useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || abort.current) return;
    setError("");
    const user: ChatMessage = { id: newId(), role: "user", parts: [{ type: "text", text: trimmed }] };
    const history = [...latest.current, user];
    let assistant: ChatMessage = { id: newId(), role: "assistant", parts: [] };
    setMessages([...history, assistant]);
    setStatus("submitted");
    const controller = new AbortController();
    abort.current = controller;
    try {
      await streamChat(history, controller.signal, (chunk) => {
        if (chunk.type === "error") {
          setError(chunk.errorText || "The assistant failed.");
          return;
        }
        const next = applyChunk(assistant, chunk);
        if (next === assistant) return;
        assistant = next;
        setStatus("streaming");
        setMessages([...history, assistant]);
      });
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      abort.current = null;
      setStatus("ready");
      // A tool call that never finished (stopped, failed) would be a dangling call
      // in the next request; the server drops it, and an empty reply is not kept.
      const final = assistant.parts.length ? [...history, assistant] : history;
      setMessages(final);
      save(final);
    }
  }, []);

  /** A clip was saved to the Outputs history: remember where, so its button says so after a reload. */
  const markClipSaved = React.useCallback((clipId: string, folder: string) => {
    const mark = (list: ChatMessage[]) =>
      list.map((m) => ({
        ...m,
        parts: m.parts.map((p) =>
          p.type === "dynamic-tool" && p.output?.audio?.some((a) => a.id === clipId)
            ? {
                ...p,
                output: { ...p.output, text: p.output.text, audio: p.output.audio.map((a) => (a.id === clipId ? { ...a, history: folder } : a)) },
              }
            : p,
        ),
      }));
    const next = mark(latest.current);
    latest.current = next;
    setMessages(next);
    save(next);
  }, []);

  const clear = React.useCallback(() => {
    abort.current?.abort();
    setMessages([]);
    setError("");
    save([]);
  }, []);

  return { messages, status, error, send, stop, clear, markClipSaved };
};
