import React from "react";
import { useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { SchemaView } from "./SchemaView";
import type { SchemaDoc } from "./types";

// Pages that ship with the app. An extension's own page will come from its server instead (lane A, step 2).
const bundled = import.meta.glob<{ default: SchemaDoc }>("./pages/*.json");

const key = (id: string) => `./pages/${id}.json`;

/** /react/schema/:id draws the schema page `id` in the app's usual frame. */
export default function SchemaPage() {
  const id = useParams().id ?? "";
  const [doc, setDoc] = React.useState<SchemaDoc | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let live = true;
    setDoc(null);
    setError("");
    const load = Object.prototype.hasOwnProperty.call(bundled, key(id)) ? bundled[key(id)] : undefined;
    if (!load) {
      setError(`There is no schema page "${id}".`);
      return;
    }
    load().then(
      (m) => live && setDoc(m.default),
      (e) => live && setError(String(e))
    );
    return () => {
      live = false;
    };
  }, [id]);

  const title = doc && typeof doc.page === "object" && doc.page && typeof doc.page.props?.title === "string" ? doc.page.props.title : id;
  return (
    <Template title={title}>
      {error ? <div className="p-4 text-destructive">{error}</div> : doc ? <SchemaView doc={doc} /> : <div className="p-4 text-muted-foreground">Loading…</div>}
    </Template>
  );
}
