import { Inter } from "@/shims/font";
import React from "react";
import {
  ArrowRightIcon,
  BlocksIcon,
  HistoryIcon,
  NetworkIcon,
  PlugIcon,
  SearchIcon,
  SettingsIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";

import { Template } from "../components/Template";
import Head from "@/shims/head";
import Link from "@/shims/link";
import { ModelGroup } from "../components/ModelGroup";
import { MODEL_GROUPS, matchesModel } from "../data/models";
import { useInstalledEngines } from "../functions/engineState";

export const inter = Inter({ subsets: ["latin"] });

const QUICK_LINKS = [
  {
    href: "/pipeline",
    title: "Pipeline",
    text: "Run audio through a generation model, then refine it.",
    Icon: WorkflowIcon,
  },
  {
    href: "/chains",
    title: "Chains",
    text: "A node-graph editor for TTS and audio steps.",
    Icon: NetworkIcon,
  },
  {
    href: "/outputs/outputs",
    title: "History",
    text: "Everything you generated, and your favorites.",
    Icon: HistoryIcon,
  },
  {
    href: "/openai",
    title: "OpenAI-style API",
    text: "Endpoints other apps can use to generate speech.",
    Icon: PlugIcon,
  },
  {
    href: "/tools/engines",
    title: "Engines",
    text: "Install, start and stop the models' engines.",
    Icon: BlocksIcon,
  },
  {
    href: "/settings/server",
    title: "Settings",
    text: "Server port, model folders and more.",
    Icon: SettingsIcon,
  },
];

export default function Home() {
  const [query, setQuery] = React.useState("");
  const installed = useInstalledEngines();

  const all = MODEL_GROUPS.flatMap((g) => g.models);
  const shown = all.filter((m) => matchesModel(m, query)).length;
  // Cards that share an engine (Musicgen and MAGNeT) count once.
  const engines = [...new Set(all.flatMap((m) => (m.pkg ? [m.pkg] : [])))];
  const installedCount = installed ? engines.filter((p) => installed[p]).length : null;

  return (
    <Template>
      <Head>
        <title>TTS WebUI</title>
      </Head>
      <div className="flex w-full max-w-6xl flex-col gap-10 py-2">
        <section className="rounded-2xl border bg-card p-6 text-card-foreground shadow-xs sm:p-8">
          <h2 className="text-3xl font-bold tracking-tight">
            Speech, music and voices, on your own machine.
          </h2>
          <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
            Pick a model below to generate audio, or chain several steps together. Everything
            runs locally.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/react/text-to-speech/kokoro"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-primary/90"
            >
              Start with Kokoro <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link
              href="/tools/engines"
              className="inline-flex items-center rounded-md border px-4 py-2 font-medium hover:bg-muted"
            >
              Manage engines
            </Link>
            <Link
              href="/tools/extension-catalog"
              className="inline-flex items-center rounded-md border px-4 py-2 font-medium hover:bg-muted"
            >
              Extension catalog
            </Link>
            {installedCount !== null && (
              <span className="text-sm text-muted-foreground">
                {installedCount} of {engines.length} engines installed
              </span>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-xl font-semibold">Jump to</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_LINKS.map(({ href, title, text, Icon }) => (
              <Link
                key={href}
                href={href}
                className="flex items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-shadow hover:shadow-md"
              >
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-muted-foreground">{text}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-8">
          <div className="relative max-w-md">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter models: kokoro, music, voice cloning…"
              aria-label="Filter models"
              className="h-10 w-full rounded-md border bg-card pl-9 pr-9 text-sm text-card-foreground placeholder:text-muted-foreground"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear the filter"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted"
              >
                <XIcon className="h-4 w-4" />
              </button>
            )}
          </div>
          {MODEL_GROUPS.map((g) => (
            <ModelGroup key={g.id} id={g.id} query={query} />
          ))}
          {shown === 0 && (
            <p className="text-muted-foreground">
              No model matches “{query}”. More engines are in the{" "}
              <Link className="underline" href="/tools/extension-catalog">
                extension catalog
              </Link>
              .
            </p>
          )}
        </div>
      </div>
    </Template>
  );
}
