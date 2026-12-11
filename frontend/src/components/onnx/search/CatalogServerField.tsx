import { field, muted } from "./styles";

/** Which catalog server the page asks. */
export const CatalogServerField = ({ server, onServer }: { server: string; onServer: (server: string) => void }) => (
  <label className={`flex flex-wrap items-center gap-2 text-sm ${muted}`}>
    Catalog (this app's own, or a standalone onnx-models server's address)
    <input className={`${field} w-80`} value={server} onChange={(e) => onServer(e.target.value)} />
  </label>
);
