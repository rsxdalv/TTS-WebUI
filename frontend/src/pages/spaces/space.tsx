import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../../components/Template";
import { type SpaceInfo, parseSpaceId, probeSpace, spacePageUrl } from "../../functions/hfSpace";

const ext = "inline-flex items-center rounded-sm border px-3 py-1 hover:bg-gray-100 dark:hover:bg-gray-800";

/**
 * /spaces/<owner>/<name>: a Hugging Face Space as a source of a model. The page
 * asks Hugging Face about the Space (status, whether it may be framed), and
 * loads the Space in a frame only when the person presses the button.
 *
 * The frame is sandboxed with an opaque origin: scripts, forms and downloads, but
 * never allow-same-origin (the Space is someone else's code; see SECURITY-NOTES).
 */
const SpacePage = () => {
  const { owner = "", name = "" } = useParams();
  const id = `${owner}/${name}`;
  const valid = !!parseSpaceId(id);
  const [info, setInfo] = React.useState<SpaceInfo | null>(null);
  const [error, setError] = React.useState("");
  const [framed, setFramed] = React.useState(false);

  React.useEffect(() => {
    setInfo(null);
    setError("");
    setFramed(false);
    if (!valid) return;
    let live = true;
    probeSpace(id)
      .then((i) => live && setInfo(i))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [id, valid]);

  if (!valid) {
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
      <div className="flex w-full max-w-5xl flex-col gap-4 p-4">
        <div>
          <h1 className="text-xl font-bold">{id}</h1>
          <p className="text-sm text-muted-foreground">A Hugging Face Space: it runs on Hugging Face's servers, not on this computer.</p>
        </div>

        <div className="flex flex-col gap-1 rounded-md border p-3 text-sm">
          {error ? (
            <span className="text-red-600">{error}</span>
          ) : !info ? (
            <span className="text-muted-foreground">Asking Hugging Face about this Space…</span>
          ) : (
            <>
              <span>
                Status: <b>{info.stage ?? "unknown"}</b>
                {info.sdk && <> · {info.sdk}</>}
                {info.hardware && <> · {info.hardware}</>}
              </span>
              <span>
                Framing here:{" "}
                <b className={info.embeddable === false ? "text-amber-700" : info.embeddable ? "text-green-600" : ""}>
                  {info.embeddable === null ? "unknown" : info.embeddable ? "allowed" : "refused"}
                </b>{" "}
                <span className="text-muted-foreground">({info.why})</span>
              </span>
            </>
          )}
        </div>

        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
          Loading the Space sends your IP address and whatever you type or upload to Hugging Face and to the Space's
          author. It is not saved to History and is not available through the OpenAI API. Free GPU Spaces limit how
          much each visitor can use.
        </div>

        <div className="flex flex-wrap gap-2">
          {info && info.embeddable !== false && !framed && (
            <button
              type="button"
              onClick={() => setFramed(true)}
              className="rounded-sm bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
            >
              Load the Space in a frame
            </button>
          )}
          {info && (
            <a href={info.host} target="_blank" rel="noopener noreferrer" className={ext}>
              Open the Space itself ↗
            </a>
          )}
          <a href={spacePageUrl(id)} target="_blank" rel="noopener noreferrer" className={ext}>
            Open on huggingface.co ↗
          </a>
        </div>

        {info && framed && (
          <iframe
            title={id}
            src={info.host}
            sandbox="allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            className="h-[80vh] w-full rounded-md border bg-white"
          />
        )}
      </div>
    </Template>
  );
};

export default SpacePage;
