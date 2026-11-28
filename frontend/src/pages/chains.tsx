import React from "react";
import { Template } from "../components/Template";
import { ChainsEditor } from "../chains/ui/ChainsEditor";

/**
 * Chains: a node graph for text, speech and audio steps. The editor is
 * lazy-loaded with this page, so the rest of the app does not pay for it.
 * See documentation/NODE-GRAPH-SPEC.md.
 *
 * The canvas is the page: it runs to the window's edges and takes the height
 * the menu leaves. Template pads its content (px-8 py-6) and puts a gap between
 * the menu and the content, so the wrapper cancels those: the sides and the
 * bottom always, the top by what is above it (the padding when nothing is, the
 * gap when a menu is).
 */
const ChainsPage = () => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [pull, setPull] = React.useState(0);

  React.useLayoutEffect(() => {
    const el = ref.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const measure = () => {
      const cs = getComputedStyle(main);
      const top = el.getBoundingClientRect().top - main.getBoundingClientRect().top + pull;
      const pad = parseFloat(cs.paddingTop) || 0;
      const gap = parseFloat(cs.rowGap) || 0;
      // nothing visible above: cancel the page's top padding; a menu above: cancel only the gap
      setPull(top <= pad + 1 ? top : gap);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  }, [pull]);

  return (
    <Template title="Chains">
      <div
        ref={ref}
        style={{ marginTop: -pull }}
        className="-mx-8 -mb-6 flex w-[calc(100%+4rem)] flex-1 flex-col"
      >
        <ChainsEditor />
      </div>
    </Template>
  );
};

export default ChainsPage;
