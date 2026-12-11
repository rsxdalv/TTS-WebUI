import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useGradioTabs } from "../functions/gradioTabs";
import { useInstalledEngines } from "../functions/engineState";
import { useAudioCppModels } from "../functions/audioCppModels";
import { useOnnxEngines } from "../functions/onnxEngines";
import { cn } from "../lib/utils";
import { tagLabel } from "./menu/labels";
import { Badge, Button, buttonClass, Card, kit, Section } from "./kit";
import {
  installedState,
  mergedGroups,
  splitInstalled,
  submenuOf,
  type MergedEntry,
  type MergedGroup,
} from "../functions/merged";

/** One model: what it is, whether it is installed, and a button for each way to open it (the main one first in color). */
const EntryCard = ({ e, state }: { e: MergedEntry; state: boolean | null }) => {
  const submenu = submenuOf(e);
  const links = submenu.length > 0 ? submenu : [{ href: e.href, text: "Open" }];
  return (
    <li>
      <Card stripe={state ? "success" : "neutral"} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className={cn("text-base font-semibold", kit.ink)}>{e.title}</h3>
          {state !== null && <Badge tone={state ? "success" : "neutral"}>{state ? "installed" : "not installed"}</Badge>}
          {e.tags?.map((t) => (
            <Badge key={t} tone={t === "unstable" || t === "planned" || t === "early-access" ? "warning" : "info"}>
              {tagLabel(t)}
            </Badge>
          ))}
        </div>
        {e.description && <p className={kit.prose}>{e.description}</p>}
        <div className="flex flex-wrap gap-2">
          {links.map((l) => (
            <Link key={l.href} to={l.href} className={buttonClass(l.href === e.href && state !== false ? "primary" : "secondary")}>
              {l.text}
            </Link>
          ))}
        </div>
      </Card>
    </li>
  );
};

/** The models that are not installed: folded away, unless there is nothing else to show or the address asks for them (#more). */
const NotInstalled = ({ id, count, startOpen, children }: { id: string; count: number; startOpen: boolean; children: React.ReactNode }) => {
  const { hash } = useLocation();
  const asked = hash === "#more";
  const [chosen, setChosen] = React.useState<boolean | null>(null);
  const open = chosen ?? (startOpen || asked);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!asked) return;
    setChosen(null);
    ref.current?.scrollIntoView?.({ block: "start" });
  }, [asked]);
  return (
    <div ref={ref} id={id} className="scroll-mt-4">
      <Section
        title="Not installed"
        count={count}
        actions={
          <Button aria-expanded={open} onClick={() => setChosen(!open)}>
            {open ? "Hide" : `Show ${count}`}
          </Button>
        }
        bodyClassName={open ? undefined : "hidden"}
      >
        {open && <ul className="flex flex-col gap-2">{children}</ul>}
      </Section>
    </div>
  );
};

/**
 * The merged list: the models of the original UI and the engines of the catalog,
 * by group. A model that an engine runs is one card with a button per variant
 * ("Python · React page", "Python · Gradio tab", ...) and the
 * model's About page; an engine that no model page has opens its Gradio tab. Each
 * group shows what is ready to use and, under "Not installed", the rest.
 *
 * `group` limits it to one group (the page of that group); without it, every
 * group, each a block with an id. `children` goes between the two lists.
 */
export const MergedList = ({ group, headings = true, children }: { group?: string; headings?: boolean; children?: React.ReactNode }) => {
  const tabs = useGradioTabs();
  const installed = useInstalledEngines();
  const audioCpp = useAudioCppModels();
  const onnx = useOnnxEngines();
  const all = React.useMemo(() => mergedGroups(tabs, audioCpp, onnx), [tabs, audioCpp, onnx]);
  const groups: MergedGroup[] = group ? all.filter((g) => g.id === group) : all;

  const card = (e: MergedEntry) => <EntryCard key={e.href + e.title} e={e} state={installedState(e, installed, audioCpp, onnx)} />;

  return (
    <>
      {groups.map((g) => {
        const { here, more } = splitInstalled(g.entries, installed, audioCpp, onnx);
        return (
          <div key={g.id} id={g.id} className="flex flex-col gap-5">
            {headings && <h2 className={cn("text-lg font-semibold", kit.ink)}>{g.title}</h2>}
            <Section title="Ready to use" count={here.length}>
              {here.length > 0 ? (
                <ul className="flex flex-col gap-2">{here.map(card)}</ul>
              ) : (
                <p className={kit.prose}>No model of this kind is installed yet.</p>
              )}
            </Section>
            {children}
            {more.length > 0 && (
              <NotInstalled id={`${g.id}-more`} count={more.length} startOpen={here.length === 0}>
                {more.map(card)}
              </NotInstalled>
            )}
          </div>
        );
      })}
    </>
  );
};
