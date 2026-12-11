import { Link } from "react-router-dom";
import { onnxModelHref } from "../../../functions/onnxRun";
import { button } from "./styles";
import type { Entry, RowContext } from "./types";

/** The last cell of a row: Open and Remove for an installed model, Install for one that can be, and Files / Pin snippet. */
export const RowActions = ({ entry: e, ctx }: { entry: Entry; ctx: RowContext }) => {
  const installed = e.package ? ctx.installed[e.package] : undefined;
  const refused = ctx.privileges !== null && !ctx.privileges.allowed;
  return (
    <td className="whitespace-nowrap">
      <span className="flex gap-1">
        {installed ? (
          <>
            <Link className={button} to={onnxModelHref(installed)}>
              Open
            </Link>
            {installed.user && (
              <button className={button} onClick={() => ctx.onRemove(e.package!)}>
                Remove
              </button>
            )}
          </>
        ) : e.runnable && !e.pinned ? (
          <button
            className={button}
            disabled={ctx.installing || refused}
            title={refused ? "Installing is done on the control port" : ""}
            onClick={() => ctx.onInstall(e)}
          >
            Install
          </button>
        ) : null}
        <button className={button} onClick={() => ctx.onDetail(e)}>
          {e.origin === "huggingface" ? "Files" : "Pin snippet"}
        </button>
      </span>
    </td>
  );
};
