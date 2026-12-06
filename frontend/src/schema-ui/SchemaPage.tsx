import React from "react";
import { useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { SchemaView } from "./SchemaView";
import { bundledPage } from "./bundled";

/** /react/schema/:id draws the bundled schema page `id` in the app's usual frame. */
export default function SchemaPage() {
  const id = useParams().id ?? "";
  const entry = React.useMemo(() => bundledPage(id), [id]);
  const [json, setJson] = React.useState<unknown>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let live = true;
    setJson(null);
    setError("");
    if (!entry) {
      setError(`There is no schema page "${id}".`);
      return;
    }
    entry.load().then(
      (j) => live && setJson(j),
      (e) => live && setError(String(e))
    );
    return () => {
      live = false;
    };
  }, [id, entry]);

  const title = json && typeof json === "object" && typeof (json as { title?: unknown }).title === "string" ? (json as { title: string }).title : id;
  return (
    <Template title={title}>
      {error ? <div className="p-4 text-destructive">{error}</div> : json && entry ? <SchemaView json={json} options={entry.options} /> : <div className="p-4 text-muted-foreground">Loading…</div>}
    </Template>
  );
}
