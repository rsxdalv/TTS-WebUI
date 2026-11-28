import React from "react";
import type { ChatMessage } from "./chat";

/**
 * The Assistant's chats, kept in this browser (localStorage). The server keeps
 * nothing. The list is what the sidebar shows under "Assistant", one entry per
 * chat, newest first; a chat is opened at /assistant/<id>, and /assistant itself
 * is an empty new chat that only becomes an entry when its first message is sent.
 */
export type Chat = {
  id: string;
  title: string;
  /** Who wrote the title: not set means the page (the start of the first message). */
  titleBy?: "model" | "user";
  created: number;
  updated: number;
  messages: ChatMessage[];
};

const KEY = "tts-webui-assistant-chats-v2";
const OLD_KEY = "tts-webui-assistant-chat-v1"; // the single chat of the first version
const EVENT = "tts-webui-assistant-chats";
const MAX_CHATS = 60;
const MAX_MESSAGES = 200;
const EMPTY: Chat[] = [];

let current: Chat[] | null = null;
const listeners = new Set<() => void>();

const valid = (c: unknown): c is Chat => {
  const x = c as Chat;
  return !!x && typeof x.id === "string" && typeof x.title === "string" && Array.isArray(x.messages);
};

/** Titles are the start of the first message, on one line. */
export const titleFrom = (text: string): string => {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "New chat";
  return t.length > 48 ? t.slice(0, 47).trimEnd() + "…" : t;
};

const load = (): Chat[] => {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(valid) : [];
    }
    // The first version kept one chat under another key: it becomes the first entry.
    const old = window.localStorage.getItem(OLD_KEY);
    if (old) {
      const messages = JSON.parse(old) as ChatMessage[];
      window.localStorage.removeItem(OLD_KEY);
      if (Array.isArray(messages) && messages.length) {
        const first = messages.find((m) => m.role === "user");
        const text = first ? first.parts.map((p) => (p.type === "text" ? p.text : "")).join("") : "";
        const now = Date.now();
        const migrated = [{ id: newChatId(), title: titleFrom(text), created: now, updated: now, messages }];
        window.localStorage.setItem(KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // unreadable or blocked storage: start with no chats
  }
  return [];
};

const get = (): Chat[] => (current ??= load());

const notify = () => listeners.forEach((l) => l());

const set = (next: Chat[]) => {
  current = next.slice().sort((a, b) => b.updated - a.updated).slice(0, MAX_CHATS);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // storage full or blocked: the chats live until the page is closed
  }
  notify();
  window.dispatchEvent(new Event(EVENT));
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Another tab changed them: read again.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      current = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

let counter = 0;
export const newChatId = () => `c${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** All chats, newest first. */
export const useChats = (): Chat[] => React.useSyncExternalStore(subscribe, get, () => EMPTY);

export const getChat = (id: string): Chat | undefined => get().find((c) => c.id === id);

/** Stores the messages of a chat. A chat that does not exist yet is created, titled after its first message. */
export const saveChatMessages = (id: string, messages: ChatMessage[]) => {
  const list = get();
  const at = list.findIndex((c) => c.id === id);
  const now = Date.now();
  const kept = messages.slice(-MAX_MESSAGES);
  if (at < 0) {
    if (!kept.length) return;
    const first = kept.find((m) => m.role === "user");
    const text = first ? first.parts.map((p) => (p.type === "text" ? p.text : "")).join("") : "";
    set([{ id, title: titleFrom(text), created: now, updated: now, messages: kept }, ...list]);
  } else {
    set(list.map((c, i) => (i === at ? { ...c, messages: kept, updated: now } : c)));
  }
};

/** The user's own title: from then on the model's title never replaces it. */
export const renameChat = (id: string, title: string) => {
  const t = titleFrom(title);
  set(get().map((c) => (c.id === id ? { ...c, title: t, titleBy: "user" } : c)));
};

/**
 * The title the model wrote in its first answer (the setting "model names new
 * chats"). It replaces the one made from the first message, but not one the user typed.
 */
export const setModelTitle = (id: string, title: string) => {
  const t = titleFrom(title);
  set(get().map((c) => (c.id === id && c.titleBy !== "user" ? { ...c, title: t, titleBy: "model" } : c)));
};

export const deleteChat = (id: string) => set(get().filter((c) => c.id !== id));
