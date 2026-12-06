import React from "react";

/**
 * The OpenAI TTS API and its voice presets (API Config) as a Settings section with a page under it. They are the former Tools pages; the
 * pages are loaded when the section is opened, as they are large and the window is on every page.
 */
const OpenAiTtsApi = React.lazy(() => import("../../pages/tools/openai_tts_api"));
const ApiConfig = React.lazy(() => import("../../pages/tools/_api_config"));

const Loading = () => <p className="text-sm text-muted-foreground">Loading…</p>;

export const OpenAiTtsApiSettings = () => (
  <React.Suspense fallback={<Loading />}>
    <OpenAiTtsApi />
  </React.Suspense>
);

/** The pages under OpenAI TTS API in the Settings window's sidebar. */
export const OPENAI_API_PAGES: { id: string; label: string; render: () => React.ReactNode }[] = [
  {
    id: "api-config",
    label: "API Config",
    render: () => (
      <React.Suspense fallback={<Loading />}>
        <ApiConfig />
      </React.Suspense>
    ),
  },
];
