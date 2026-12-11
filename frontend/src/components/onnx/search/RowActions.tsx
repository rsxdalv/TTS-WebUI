import { Code, Download, Files, SquareArrowOutUpRight, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { onnxModelHref } from "../../../functions/onnxRun";
import { InstallState } from "./InstallState";
import { SampleButton } from "./SampleButton";
import type { Entry, RowContext } from "./types";

/** An icon with no frame until it is pointed at or focused, so a page of rows does not read as a page of buttons. */
const quiet =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-sm hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600";
const plain = `${quiet} text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100`;
/** Install and Open are what a row is for: the same quiet button, in the accent color. */
const accented = `${quiet} text-sky-700 dark:text-sky-400`;
const danger = `${quiet} text-gray-600 hover:text-red-700 dark:text-gray-400 dark:hover:text-red-400`;
const icon = "size-4";

/** What an icon button says: its name for screen readers, and a tooltip (the name too, unless it needs more). */
const says = (label: string, tooltip = label) => ({ "aria-label": label, title: tooltip });

/** The last cell of a row: Open and Remove for an installed model, Install for one that can be, and its code or files. */
export const RowActions = ({ entry: e, ctx }: { entry: Entry; ctx: RowContext }) => {
  const installed = e.package ? ctx.installed[e.package] : undefined;
  const refused = ctx.privileges !== null && !ctx.privileges.allowed;
  const hf = e.origin === "huggingface";
  const name = e.title ?? e.name;
  const DetailIcon = hf ? Files : Code;
  return (
    <td className="whitespace-nowrap pr-1">
      <span className="flex items-center justify-end gap-0.5">
        <SampleButton entry={e} />
        <InstallState entry={e} ctx={ctx}>
          {installed ? (
            <>
              <Link className={accented} to={onnxModelHref(installed)} {...says(`Open ${name}`, "Open")}>
                <SquareArrowOutUpRight className={icon} aria-hidden />
              </Link>
              {installed.user && (
                <button
                  type="button"
                  className={danger}
                  {...says(`Remove ${name}`, "Remove")}
                  onClick={() => ctx.onRemove(e.package!)}
                >
                  <Trash2 className={icon} aria-hidden />
                </button>
              )}
            </>
          ) : e.runnable && !e.pinned ? (
            <button
              type="button"
              className={accented}
              disabled={ctx.installing || refused}
              {...says(`Install ${name}`, refused ? "Installing is done on the control port" : "Install")}
              onClick={() => ctx.onInstall(e)}
            >
              <Download className={icon} aria-hidden />
            </button>
          ) : null}
        </InstallState>
        <button
          type="button"
          className={plain}
          {...(hf
            ? says(`Files of ${name}`, "List the files in this Hugging Face repository")
            : says(`Code snippet for ${name}`, "Code snippet: the Go code that adds this exact file (address and checksum) to the app"))}
          onClick={() => ctx.onDetail(e)}
        >
          <DetailIcon className={icon} aria-hidden />
        </button>
      </span>
    </td>
  );
};
