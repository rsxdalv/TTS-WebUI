import React from "react";
import { Template } from "../../components/Template";
import { AssistantChat } from "../../components/assistant/AssistantChat";
import { useAssistantSettings } from "../../components/assistant/settings";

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
 * page. The model and its keys are in the Settings window, section Assistant.
 * See documentation/core-rewrite/ASSISTANT.md.
 */
const AssistantPage = () => {
  const { settings, error } = useAssistantSettings();
  const box = React.useRef<HTMLDivElement>(null);
  const height = useFillHeight(box);
  return (
    <Template title="Assistant">
      <div ref={box} className="w-full" style={{ height }}>
        <AssistantChat settings={settings} settingsError={error} />
      </div>
    </Template>
  );
};

export default AssistantPage;
