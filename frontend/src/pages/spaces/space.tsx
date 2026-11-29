import React from "react";
import { Link, useParams } from "react-router-dom";
import { XIcon } from "lucide-react";
import { Template } from "../../components/Template";
import { guessHost, parseSpaceId, probeSpace, spacePageUrl } from "../../functions/hfSpace";

const NOTICE_KEY = "hf-space-notice-dismissed";

const noticeDismissed = (): boolean => {
  try {
    return localStorage.getItem(NOTICE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * /spaces/<owner>/<name>: a Hugging Face Space as a source of a model, shown in a
 * frame that fills the page. The frame loads at once; the address is built from
 * the validated Space id. In the background the page reads the Space's own framing
 * rules, and if it refuses to be framed the frame is replaced by a link out.
 *
 * The frame is sandboxed with an opaque origin: scripts, forms and downloads, but
 * never allow-same-origin (the Space is someone else's code; see SECURITY-NOTES).
 * A notice about where the data goes floats over the frame until dismissed.
 */
const SpacePage = () => {
  const { owner = "", name = "" } = useParams();
  const id = `${owner}/${name}`;
  const host = parseSpaceId(id) ? guessHost(id) : null;
  const [refused, setRefused] = React.useState(false);
  const [notice, setNotice] = React.useState(!noticeDismissed());

  React.useEffect(() => {
    setRefused(false);
    if (!host) return;
    let live = true;
    probeSpace(id)
      .then((i) => live && setRefused(i.embeddable === false))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, host]);

  const dismiss = () => {
    setNotice(false);
    try {
      localStorage.setItem(NOTICE_KEY, "1");
    } catch {
      /* private window: dismissed until the page closes */
    }
  };

  if (!host) {
    return (
      <Template title="Hugging Face Space">
        <div className="p-4">
          Not a Space id. <Link to="/folded" className="underline">Folded</Link>
        </div>
      </Template>
    );
  }

  return (
    <Template title={`Space · ${id}`}>
      {/* The Template pads its page (px-8 py-6); this page bleeds out of it, so the frame fills the whole area. */}
      <div className="relative -mx-8 -mb-6 min-h-[70vh] flex-1 self-stretch md:-mt-6">
        {refused ? (
          <div className="p-4 text-sm">
            {id} does not allow itself to be shown inside other sites.{" "}
            <a href={spacePageUrl(id)} target="_blank" rel="noopener noreferrer" className="underline">
              Open it on huggingface.co ↗
            </a>
          </div>
        ) : (
          <iframe
            title={id}
            src={host}
            sandbox="allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full border-0 bg-white"
          />
        )}
        {notice && (
          <div
            role="note"
            className="absolute right-4 top-4 z-10 flex max-w-sm items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-gray-900 shadow-lg dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <p>
              <b>{id}</b> is a Hugging Face Space: it runs on Hugging Face's servers, not on this computer. Your IP
              address and whatever you type or upload go to Hugging Face and the Space's author. Nothing is saved to
              History, and it is not available through the OpenAI API. Free GPU Spaces limit how much each visitor
              can use.
            </p>
            <button
              type="button"
              aria-label="Dismiss"
              title="Dismiss"
              onClick={dismiss}
              className="-mr-1 -mt-1 shrink-0 rounded-sm p-1 hover:bg-amber-200 dark:hover:bg-amber-900"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </Template>
  );
};

export default SpacePage;
