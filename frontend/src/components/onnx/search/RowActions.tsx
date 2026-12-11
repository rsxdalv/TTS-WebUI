import { Download, Files, Pin, Play, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { onnxModelHref } from "../../../functions/onnxRun";
import { InstallState } from "./InstallState";
import { SampleButton } from "./SampleButton";
import { button, buttonPrimary } from "./styles";
import type { Entry, RowContext } from "./types";

/** A button with an icon beside its label. */
const layout = "inline-flex items-center gap-1";
const action = `${button} ${layout}`;
const primaryAction = `${buttonPrimary} ${layout}`;
const icon = "size-3.5 shrink-0";

/** The last cell of a row: Open and Remove for an installed model, Install for one that can be, and Files / Pin snippet. */
export const RowActions = ({ entry: e, ctx }: { entry: Entry; ctx: RowContext }) => {
  const installed = e.package ? ctx.installed[e.package] : undefined;
  const refused = ctx.privileges !== null && !ctx.privileges.allowed;
  const hf = e.origin === "huggingface";
  const DetailIcon = hf ? Files : Pin;
  return (
    <td className="whitespace-nowrap">
      <span className="flex gap-1">
        <SampleButton entry={e} />
        <InstallState entry={e} ctx={ctx}>
        {installed ? (
          <>
            <Link className={action} to={onnxModelHref(installed)}>
              <Play className={icon} aria-hidden />
              Open
            </Link>
            {installed.user && (
              <button className={action} onClick={() => ctx.onRemove(e.package!)}>
                <Trash2 className={icon} aria-hidden />
                Remove
              </button>
            )}
          </>
        ) : e.runnable && !e.pinned ? (
          <button
            className={primaryAction}
            disabled={ctx.installing || refused}
            title={refused ? "Installing is done on the control port" : ""}
            onClick={() => ctx.onInstall(e)}
          >
            <Download className={icon} aria-hidden />
            Install
          </button>
        ) : null}
        </InstallState>
        <button className={action} onClick={() => ctx.onDetail(e)}>
          <DetailIcon className={icon} aria-hidden />
          {hf ? "Files" : "Pin snippet"}
        </button>
      </span>
    </td>
  );
};
