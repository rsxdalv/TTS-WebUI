import { Notice, kit } from "../../../components/kit";
import type { ExtensionsStore } from "./useExtensions";

/** Said once at the top of a listing on a port that cannot change extensions, where the buttons are disabled. */
export function ReadOnlyNotice({ store }: { store: ExtensionsStore }) {
  if (!store.data || store.canManage) return null;
  return (
    <Notice tone="warning" data-testid="read-only-notice">
      You can browse here. Installing, updating and removing extensions is done on the control port
      {store.manageUrl ? (
        <>
          :{" "}
          <a className={kit.link} href={store.manageUrl}>
            open this page there
          </a>{" "}
          (<code>{new URL(store.manageUrl).host}</code>).
        </>
      ) : (
        "."
      )}
    </Notice>
  );
}
