import React from "react";
import { EllipsisIcon } from "lucide-react";

const LINKS = [
  { href: "https://github.com/rsxdalv/tts-webui", text: "GitHub" },
  { href: "https://forms.gle/2L62owhBsGFzdFBC8", text: "Feedback / Bug reports" },
];

/** The "⋯" button of the sidebar layout's top bar: the links that are not about the app itself. */
export const ExternalLinksMenu = () => {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="More links"
        aria-expanded={open}
        title="GitHub, feedback"
        onClick={() => setOpen(!open)}
        className="inline-flex h-8 w-8 items-center justify-center rounded border text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <EllipsisIcon className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded border bg-white p-1 text-sm shadow-lg dark:bg-gray-900">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => setOpen(false)}
              className="block rounded px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              {l.text}
            </a>
          ))}
        </div>
      )}
    </div>
  );
};
