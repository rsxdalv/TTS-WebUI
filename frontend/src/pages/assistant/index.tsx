import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { AssistantChat } from "../../components/assistant/AssistantChat";
import { deleteChat, newChatId, renameChat, useChats } from "../../components/assistant/chats";
import { useAssistantSettings } from "../../components/assistant/settings";
import { OwnerNotice } from "../../components/OwnerOnly";
import { usePrivilegesAnswer } from "../../functions/privileges";

/**
 * A CSS height that makes a box fill the window from where it starts to where
 * the page's own bottom padding starts, so it fits under whatever is above it
 * instead of guessing a number of rem. Only the offset is measured; the window
 * height is left to CSS (100dvh), so it follows the window without a listener.
 * Template pads its content; the box ends there.
 */
const useFillHeight = (ref: React.RefObject<HTMLElement | null>) => {
  const [height, setHeight] = React.useState<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    const el = ref.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      setHeight(`max(22rem, calc(100dvh - ${Math.round(top + pad)}px))`);
    };
    measure();
    // What sits above the box can change height (a banner, the header).
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  }, [ref]);
  return height;
};

/**
 * Assistant: a chat with an LLM that uses this app's own MCP tools (list the
 * speech models, generate speech) and plays the clips in the chat. It fills the
 * page. The chats are the entries under "Assistant" in the sidebar: /assistant
 * is a new chat, /assistant/<id> one of the saved ones. The model and its keys
 * are in the Settings window, section Assistant.
 * See documentation/core-rewrite/ASSISTANT.md.
 */
const AssistantPage = () => {
  const { chat: param } = useParams();
  const navigate = useNavigate();
  const chats = useChats();
  const { settings, error } = useAssistantSettings();
  const box = React.useRef<HTMLDivElement>(null);
  const height = useFillHeight(box);

  // A new chat has an id from the start, so it is the same chat (and the same
  // mounted component) before and after its first message gives it a URL. Coming
  // back to /assistant from a chat gets a fresh id. (State adjusted while rendering.)
  const [view, setView] = React.useState({ param, draft: newChatId() });
  if (view.param !== param) setView({ param, draft: param === undefined ? newChatId() : view.draft });
  const id = param ?? view.draft;
  const record = chats.find((c) => c.id === id);

  // The first message creates the chat: from then on it lives at its own URL.
  React.useEffect(() => {
    if (param === undefined && record) navigate(`/assistant/${record.id}`, { replace: true });
  }, [param, record, navigate]);

  const missing = param !== undefined && !record;
  return (
    <Template title={record?.title ? `${record.title} - Assistant` : "Assistant"}>
      <div ref={box} className="w-full" style={{ height }}>
        {missing ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="text-lg font-semibold">This chat is not here</div>
            <p className="text-sm text-muted-foreground">
              It was deleted, or it was made in another browser: chats are kept in the browser they were started in.
            </p>
            <Link to="/assistant" className="text-sm underline underline-offset-2">
              Start a new chat
            </Link>
          </div>
        ) : (
          <AssistantChat
            key={id}
            chatId={id}
            title={record?.title}
            onNew={() => navigate("/assistant")}
            onRename={(title) => renameChat(id, title)}
            onDelete={() => {
              navigate("/assistant");
              deleteChat(id);
            }}
            settings={settings}
            settingsError={error}
          />
        )}
      </div>
    </Template>
  );
};

/** The assistant runs on the owner's machine only: someone on a share link is told so. */
const AssistantRoute = () => {
  const answer = usePrivilegesAnswer();

  if (!answer) return null;
  if (!answer.privileges?.visitor) return <AssistantPage />;
  return (
    <Template title="Assistant">
      <OwnerNotice title="Assistant" what="and use its assistant" className="p-4" />
    </Template>
  );
};

export default AssistantRoute;
