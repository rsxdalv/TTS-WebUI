import React from "react";
import { ArrowUpIcon, PencilIcon, PlusIcon, SettingsIcon, SquareIcon, Trash2Icon } from "lucide-react";
import { Button } from "../ui/button";
import { DownloadNotice } from "../DownloadNotice";
import { useAssistantChat, type ChatMessage } from "./chat";
import { Markdown } from "./Markdown";
import { ToolCard } from "./ToolCard";
import { openSettings } from "../settings/SettingsDialog";
import type { AssistantSettings } from "./settings";

const SUGGESTIONS = [
  "Which text-to-speech models can you use?",
  "Say “Good morning, and welcome to TTS WebUI.”",
  "Read this sentence with two different models, so I can compare them.",
];

const TypingDots = () => (
  <div role="status" aria-label="The assistant is working" className="flex items-center gap-1 px-1 py-2">
    {[0, 150, 300].map((delay) => (
      <span
        key={delay}
        className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
        style={{ animationDelay: `${delay}ms` }}
      />
    ))}
  </div>
);

const Message = ({
  message,
  onClipSaved,
}: {
  message: ChatMessage;
  onClipSaved: (clipId: string, folder: string) => void;
}) => {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground">
          {text}
        </div>
      </div>
    );
  }
  return (
    <div className="max-w-[92%] wrap-break-word text-sm">
      {message.parts.map((p, i) =>
        p.type === "text" ? (
          <Markdown key={i}>{p.text}</Markdown>
        ) : (
          <ToolCard key={i} part={p} onClipSaved={onClipSaved} />
        ),
      )}
    </div>
  );
};

/** The prompt box: Enter sends, Shift+Enter is a new line, and it grows with the text. */
const PromptBox = ({
  busy,
  disabled,
  onSend,
  onStop,
}: {
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) => {
  const [text, setText] = React.useState("");
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  }, [text]);
  const submit = () => {
    if (!text.trim() || busy || disabled) return;
    onSend(text);
    setText("");
  };
  return (
    <form
      className="flex items-end gap-2 rounded-xl border bg-background p-2 shadow-xs"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        ref={ref}
        value={text}
        rows={1}
        aria-label="Message"
        placeholder={disabled ? "Set up a model in Settings first" : "Ask the assistant to generate speech…"}
        className="max-h-44 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-hidden placeholder:text-muted-foreground"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      {busy ? (
        <Button type="button" size="icon" variant="outline" aria-label="Stop" onClick={onStop}>
          <SquareIcon className="h-4 w-4" />
        </Button>
      ) : (
        <Button type="submit" size="icon" aria-label="Send" disabled={disabled || !text.trim()}>
          <ArrowUpIcon className="h-4 w-4" />
        </Button>
      )}
    </form>
  );
};

/** The chat's title in the toolbar. The pencil edits it in place: Enter saves, Escape leaves it. */
const ChatTitle = ({ title, onRename }: { title: string | undefined; onRename: (title: string) => void }) => {
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  if (editing && title) {
    const done = (save: boolean) => {
      setEditing(false);
      if (save && text.trim() && text.trim() !== title) onRename(text);
    };
    return (
      <input
        autoFocus
        aria-label="Chat title"
        value={text}
        maxLength={80}
        className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-lg font-semibold sm:max-w-md"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => done(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") done(true);
          if (e.key === "Escape") done(false);
        }}
      />
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <h1 className="truncate text-lg font-semibold">{title ?? "New chat"}</h1>
      {title && (
        <button
          type="button"
          aria-label="Rename this chat"
          title="Rename this chat"
          className="shrink-0 rounded-sm p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => {
            setText(title);
            setEditing(true);
          }}
        >
          <PencilIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

/**
 * The chat. It fills the box it is given (the page sizes that box): a slim
 * toolbar, the conversation taking all the space left, and the prompt at the
 * bottom. The model and keys are in the Settings window, section Assistant.
 */
export const AssistantChat = ({
  chatId,
  title,
  onNew,
  onRename,
  onDelete,
  settings,
  settingsError,
}: {
  chatId: string;
  /** The chat's title; undefined while it is a new chat that has no message yet. */
  title: string | undefined;
  onNew: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
  settings: AssistantSettings | null;
  settingsError: string;
}) => {
  const { messages, status, error, send, stop, markClipSaved } = useAssistantChat(chatId);
  const scroller = React.useRef<HTMLDivElement>(null);
  const stick = React.useRef(true);
  const busy = status !== "ready";
  const last = messages[messages.length - 1];
  const waiting = status === "submitted" || (status === "streaming" && last?.role === "assistant" && last.parts.length === 0);
  const ready = !!settings?.ready;
  const modelName = !settings
    ? ""
    : settings.provider === "demo"
      ? "demo mirror"
      : settings.provider === "anthropic"
        ? settings.anthropic_model
        : settings.openai_model;

  // Follow the answer while the reader is at the bottom; leave them alone once they scroll up.
  React.useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <div className="flex shrink-0 items-center gap-2">
        <ChatTitle title={title} onRename={onRename} />
        {modelName && (
          <span className="hidden truncate rounded-full border px-2 py-0.5 text-xs text-muted-foreground sm:inline">{modelName}</span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onNew} title="Start a new chat">
            <PlusIcon className="mr-1 h-3.5 w-3.5" /> New chat
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!title}
            title="Delete this chat"
            onClick={() => {
              if (window.confirm("Delete this chat? It cannot be brought back.")) onDelete();
            }}
          >
            <Trash2Icon className="mr-1 h-3.5 w-3.5" /> Delete
          </Button>
          <Button variant="ghost" size="sm" onClick={() => openSettings("assistant")}>
            <SettingsIcon className="mr-1 h-3.5 w-3.5" /> Settings
          </Button>
        </div>
      </div>

      {!ready && (
        <div role="alert" className="shrink-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          {settingsError
            ? `Could not read the assistant settings: ${settingsError}`
            : settings
              ? `${settings.problem ?? "The assistant is not set up."} `
              : "Loading the assistant settings…"}
          {settings && (
            <button type="button" onClick={() => openSettings("assistant")} className="underline underline-offset-2">
              Open Settings
            </button>
          )}
        </div>
      )}
      {settings && ready && !settings.speech_running && (
        <div className="shrink-0 rounded-md border px-3 py-2 text-xs text-muted-foreground">
          The OpenAI-compatible TTS API is not running at {settings.speech_base_url}, so speech requests will fail. Start it on the{" "}
          <button type="button" onClick={() => openSettings("openai-tts-api")} className="underline underline-offset-2">
            OpenAI TTS API settings
          </button>
          .
        </div>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-background p-4"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <div>
              <div className="text-lg font-semibold">Ask the assistant</div>
              <div className="text-sm text-muted-foreground">
                It uses this app’s MCP tools: it can list the speech models and generate speech, and plays the result here.
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => send(s)}
                  className="rounded-full border px-3 py-1.5 text-xs hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
            {messages.map((m) => (
              <Message key={m.id} message={m} onClipSaved={markClipSaved} />
            ))}
            {waiting && <TypingDots />}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="shrink-0 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <DownloadNotice busy={busy} className="shrink-0" />
      <div className="shrink-0">
        <PromptBox busy={busy} disabled={!ready} onSend={send} onStop={stop} />
      </div>
    </div>
  );
};
