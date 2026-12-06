import React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * The assistant's text as Markdown. What the model writes can come from tool
 * data and from the web, so it is treated as untrusted:
 * - no raw HTML (react-markdown does not render it) and javascript: links are
 *   dropped by its default URL filter;
 * - images are not rendered at all: loading an image from an address the model
 *   chose is a way to send the conversation to someone else's server;
 * - links open in a new tab without a referrer.
 * Styled with the plain Tailwind v3 classes of this app (see ASSISTANT.md for
 * the note on Tailwind v4).
 */
const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
      {children}
    </a>
  ),
  img: () => null,
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  h1: ({ children }) => <h3 className="mt-3 mb-1 text-lg font-semibold">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-3 mb-1 text-base font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-3 mb-1 font-semibold">{children}</h4>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground">{children}</blockquote>,
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-md border bg-muted p-3 text-xs">{children}</pre>
  ),
  code: ({ className, children }) => {
    const block = /language-/.test(className ?? "") || String(children).includes("\n");
    return block ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded-sm bg-muted px-1 py-0.5 text-[0.85em]">{children}</code>
    );
  },
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border px-2 py-1 text-left font-medium">{children}</th>,
  td: ({ children }) => <td className="border px-2 py-1">{children}</td>,
};

export const Markdown = React.memo(({ children }: { children: string }) => (
  <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
    {children}
  </ReactMarkdown>
));
Markdown.displayName = "Markdown";
