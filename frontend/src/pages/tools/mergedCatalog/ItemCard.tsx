import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, buttonClass, kit, type Tone } from "../../../components/kit";
import { fetchAbout } from "../../../about/library";
import { familyAboutHref } from "../../../data/families";
import { useExtState } from "../../../ext-host/registry";
import { cn } from "../../../lib/utils";
import {
  AudioCppBuildPicker,
  ExtensionActions,
  blocker,
  categoryLabel,
  isInstalled,
  openHref,
  requirementText,
  statusOf,
  type Ext,
  type ExtensionsStore,
} from "../../launcher/extensions";
import type { Entry as SearchEntry } from "../../../components/onnx/search/types";
import { defaultBuild, type AudioCppListed, type CatalogItem, type Runtime } from "./items";

const RUNTIME_TONE: Record<Runtime, Tone> = {
  Python: "info",
  ONNX: "accent",
  "audio.cpp": "warning",
  Decorators: "neutral",
  "Add-ons": "neutral",
  "Extension pages": "neutral",
};

const RUNTIME_LABEL: Record<Runtime, string> = {
  Python: "Python",
  ONNX: "ONNX",
  "audio.cpp": "audio.cpp",
  Decorators: "Decorator",
  "Add-ons": "Add-on",
  "Extension pages": "Extension page",
};

const sizeText = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

/** The way to the About page(s) of a card's model: the first is just "About", another says whose it is. */
const AboutLinks = ({ item }: { item: CatalogItem }) => (
  <>
    {item.about?.map((a, n) => (
      <Link key={a.id} className={cn("text-xs", kit.link)} to={familyAboutHref(a.id)} aria-label={`About ${a.title}`}>
        {n === 0 ? "About" : `About ${a.title}`}
      </Link>
    ))}
  </>
);

/** A model with an About page and nothing to install yet: its name, what it is, and where to read about it. */
export function AboutOnlyCard({ item, showCategory }: { item: CatalogItem; showCategory?: boolean }) {
  const id = item.about?.[0]?.id ?? "";
  const [tagline, setTagline] = useState(item.description);
  useEffect(() => {
    let alive = true;
    void fetchAbout(id).then((r) => {
      if (alive && r.ok) setTagline(r.about.tagline);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <Card className="flex h-full flex-col gap-2" data-testid={`catalog-item-${item.key}`}>
      <h3 className={cn("min-w-0 break-words font-semibold leading-snug", kit.ink)}>{item.name}</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge>Not in the app yet</Badge>
        {showCategory && <Badge>{categoryLabel(item.category)}</Badge>}
      </div>
      {tagline && (
        <p className={cn("line-clamp-3", kit.prose)} title={tagline}>
          {tagline}
        </p>
      )}
      <div className="mt-auto flex justify-end border-t border-gray-200 pt-2 dark:border-gray-700">
        <AboutLinks item={item} />
      </div>
    </Card>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <>
    <dt>{label}</dt>
    <dd className="break-all">{children}</dd>
  </>
);

const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

const Out = ({ href }: { href: string }) => (
  <a className={kit.link} href={href} target="_blank" rel="noreferrer">
    {shortUrl(href)}
  </a>
);

/** What else is known of an extension: its package, environment and requirements, and what the extension catalog says. */
function Details({ item, entry }: { item: CatalogItem; entry: Ext }) {
  const info = item.info;
  const required = entry.requirements_state.length > 0 && !entry.builtin;
  return (
    <details className={cn("text-xs", kit.muted)}>
      <summary className={cn("w-fit cursor-pointer select-none rounded", kit.focus)}>Details</summary>
      <dl className="mt-1.5 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
        <Row label="Package">
          <code className={kit.code}>{entry.package_name}</code>
        </Row>
        {(entry.proxy === "native" || info?.proxy === "native") && <Row label="Environment">its own venv</Row>}
        {required && <Row label="Requires">{entry.requirements_state.map(requirementText).join(", ")}</Row>}
        {info?.author && <Row label="Author">{info.author}</Row>}
        {info?.extension_author && info.extension_author !== info.author && <Row label="Extension by">{info.extension_author}</Row>}
        {info?.license && <Row label="License">{info.license}</Row>}
        {info?.version && <Row label="Version">{info.version}</Row>}
        {info?.extension_platform_version && <Row label="Platform version">{info.extension_platform_version}</Row>}
        {info?.extension_website && (
          <Row label="Repository">
            <Out href={info.extension_website} />
          </Row>
        )}
        {(info?.website || entry.website) && (info?.website || entry.website) !== info?.extension_website && (
          <Row label="Website">
            <Out href={(info?.website || entry.website)!} />
          </Row>
        )}
      </dl>
    </details>
  );
}

/** One thing to get: what it is, what runs it, and the one thing to do with it (Install, or Open if you have it). */
export function ItemCard({
  item,
  store,
  showCategory,
  onAddJson,
  onInstallModel,
  installRefused,
}: {
  item: CatalogItem;
  store: ExtensionsStore;
  showCategory?: boolean;
  /** Hands a catalog-only entry to the Add from JSON panel. */
  onAddJson?: (item: CatalogItem) => void;
  /** Installs a model the ONNX searcher found. */
  onInstallModel?: (e: SearchEntry) => void;
  /** Installing is not allowed on this port. */
  installRefused?: boolean;
}) {
  const [picked, setPicked] = useState("");
  const { pages: addOnPages } = useExtState();
  const entry = item.builds.find((e) => e.package_name === picked) ?? defaultBuild(item);
  const model = (store.audioCpp as AudioCppListed[] | null)?.find((m) => m.package === entry?.package_name);
  const had = item.search || item.audioSearch ? false : entry ? isInstalled(entry) : true;
  const status = item.search || item.audioSearch ? null : entry ? (had ? statusOf(entry) : null) : item.page?.problem || item.addOn?.problem ? { label: "Not served", tone: "danger" as const } : { label: "Installed", tone: "success" as const };
  const blocked = entry && !had ? blocker(entry) : undefined;
  const facts = [model?.size_mb ? sizeText(model.size_mb) : "", model?.license ?? ""].filter(Boolean).join(" · ");

  const action = () => {
    if (item.audioSearch) {
      return (
        <Link className={cn("text-xs", kit.link)} to="/extensions/audiocpp-search">
          In the searcher
        </Link>
      );
    }
    if (item.search) {
      const e = item.search;
      return (
        <span className="flex items-center gap-2">
          <Link className={cn("text-xs", kit.link)} to={`/extensions/onnx-search?q=${encodeURIComponent(e.name)}`}>
            In the searcher
          </Link>
          {e.runnable && !e.pinned && (
            <Button
              variant="primary"
              disabled={!!store.busy || !!installRefused}
              title={installRefused ? "Done on the control port" : undefined}
              onClick={() => onInstallModel?.(e)}
            >
              Install
            </Button>
          )}
        </span>
      );
    }
    if (entry) {
      if (item.catalogOnly && !had)
        return (
          <Button variant="primary" onClick={() => onAddJson?.(item)} title="This entry is not in the app's list: add it from JSON">
            Add from JSON
          </Button>
        );
      if (!had)
        return (
          <Button
            variant="primary"
            disabled={!store.canManage || !!store.busy || !!blocked}
            title={!store.canManage ? "Done on the control port" : blocked ? requirementText(blocked) : undefined}
            onClick={() => store.run(entry, "install")}
          >
            {store.busy === entry.package_name ? "Installing…" : "Install"}
          </Button>
        );
      return null; // what you have is managed by the actions row
    }
    // an extension page runs on the normal port only (the one that cannot manage); an add-on's page is there once loaded
    const addOnPage = item.addOn && addOnPages.find((p) => p.owner === item.addOn!.id);
    const href = addOnPage
      ? addOnPage.path.replace(/\/\*$/, "")
      : item.page && !item.page.problem && !store.canManage
        ? `/react/ext-page/${encodeURIComponent(item.page.id)}`
        : "";
    return href ? (
      <Link className={buttonClass("secondary")} to={href}>
        Open
      </Link>
    ) : (
      <Link className={buttonClass("ghost")} to="/add-ons">
        Details
      </Link>
    );
  };

  return (
    <Card stripe={had ? "success" : undefined} className="flex h-full flex-col gap-2" data-testid={`catalog-item-${item.key}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className={cn("min-w-0 break-words font-semibold leading-snug", kit.ink)}>{item.name}</h3>
        {status && <Badge tone={status.tone}>{status.label}</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={RUNTIME_TONE[item.runtime as Runtime]}>{RUNTIME_LABEL[item.runtime as Runtime]}</Badge>
        {showCategory && <Badge>{categoryLabel(item.category)}</Badge>}
        {item.info?.featured && <Badge tone="accent">Featured</Badge>}
        {item.info?.recommended && <Badge tone="success">Recommended</Badge>}
        {item.info?.proxy === "native" && <Badge title="Runs in its own environment">own venv</Badge>}
        {entry?.validation === "unvalidated" && (
          <Badge tone="warning" title="Installs and starts; no audio checked">
            unvalidated
          </Badge>
        )}
      </div>
      <p className={cn("line-clamp-3", kit.prose)} title={entry?.description ?? item.description}>
        {entry?.description ?? item.description}
      </p>
      {item.audioSearch && (
        <p className={cn("text-xs", kit.muted)}>
          From the audio.cpp searcher (status upstream: {item.audioSearch.status}
          {item.audioSearch.sizeMb ? `, ${sizeText(item.audioSearch.sizeMb)}` : ""}). Not installable in this app yet: {item.audioSearch.why}.
        </p>
      )}
      {item.search && (
        <p className={cn("text-xs", kit.muted)}>
          From the ONNX searcher ({item.search.origin}).{" "}
          {!item.search.runnable && (item.search.run_note || "This app cannot run it yet.")}
        </p>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-1">
        {item.builds.length > 1 && entry && (
          <select
            className={cn(kit.field, "w-full py-1 text-xs")}
            aria-label={`Build of ${item.name}`}
            value={entry.package_name}
            onChange={(e) => setPicked(e.target.value)}
          >
            {item.builds.map((b) => (
              <option key={b.package_name} value={b.package_name}>
                {b.name}
                {isInstalled(b) ? " (installed)" : ""}
              </option>
            ))}
          </select>
        )}
        {entry && <AudioCppBuildPicker entry={entry} store={store} />}
        {entry && had && <ExtensionActions entry={entry} store={store} className="justify-start" />}
        {blocked && (
          <p className={cn("text-xs", kit.muted)}>
            Needs {requirementText(blocked)} ·{" "}
            <Link className={kit.link} to="/extensions/platforms">
              Platforms
            </Link>
          </p>
        )}
        {entry && <Details item={item} entry={entry} />}
        <div className="flex items-center justify-between gap-2 border-t border-gray-200 pt-2 dark:border-gray-700">
          <span className={cn("min-w-0 truncate text-xs", kit.muted)} title={facts || undefined}>
            {facts}
            {entry?.website && (
              <>
                {facts && " · "}
                <a className={kit.link} href={entry.website} target="_blank" rel="noreferrer">
                  website
                </a>
              </>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <AboutLinks item={item} />
            {action()}
          </span>
        </div>
      </div>
    </Card>
  );
}
