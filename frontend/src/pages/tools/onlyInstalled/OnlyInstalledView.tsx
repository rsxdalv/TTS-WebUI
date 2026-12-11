import { useState } from "react";
import { Button, Chip, Notice, SearchInput, Section, kit } from "../../../components/kit";
import { useExtState } from "../../../ext-host/registry";
import { useExtPages } from "../../../ext-pages/ExtPage";
import { errorText, goSendJson } from "../../../functions/goData";
import { usePrivileges } from "../../../functions/privileges";
import { cn } from "../../../lib/utils";
import { OperationDialog, ReadOnlyNotice, useAddOnModules, useExtensions, useInstalledExtPages } from "../../launcher/extensions";
import { BUILT_IN, installedGroups, type Item } from "./groups";
import { AddOnRow, ExtensionRow, PageRow } from "./Rows";

export function OnlyInstalledView() {
  const store = useExtensions();
  const addOns = useAddOnModules();
  const extPages = useInstalledExtPages();
  const { modules, pages: addOnPages, manifest } = useExtState();
  const runnable = useExtPages();
  const privileges = usePrivileges();
  // Add-ons and extension pages have their own routes, so their own answer to whether this port may remove them.
  const locked = privileges !== null && !privileges.allowed;
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("");
  const [showBuiltIn, setShowBuiltIn] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  const remove = async (kind: "add-ons" | "ext-pages", id: string, name: string, reload: () => Promise<void>) => {
    if (!window.confirm(`Remove ${name}?`)) return;
    setRemoving(true);
    setRemoveError("");
    try {
      await goSendJson("POST", `/api/go-data/${kind}/remove`, { id });
      await reload();
    } catch (e) {
      setRemoveError(errorText(e));
    } finally {
      setRemoving(false);
    }
  };

  const loading = (!store.data && !store.error) || addOns.items === null || extPages.items === null;
  if (loading) return <p className={cn("text-sm", kit.muted)}>Reading what is installed…</p>;

  const lists = { entries: store.entries, addOns: addOns.items ?? [], pages: extPages.items ?? [], audioCpp: store.audioCpp };
  const all = installedGroups(lists);
  const found = installedGroups(lists, query);
  // a chosen group that is gone (its last item removed) shows everything again
  const chosen = all.some((g) => g.id === only) ? only : "";
  const shown = chosen ? found.filter((g) => g.id === chosen) : found;
  const count = (id: string) => found.find((g) => g.id === id)?.items.length ?? 0;
  const total = found.filter((g) => g.id !== BUILT_IN).reduce((n, g) => n + g.items.length, 0);

  const row = (item: Item) => {
    if (item.type === "ext") return <ExtensionRow key={item.key} entry={item.ext} store={store} />;
    if (item.type === "addon") {
      const a = item.addon;
      return (
        <AddOnRow
          key={item.key}
          addOn={a}
          state={modules.find((m) => m.id === a.id)?.state ?? (manifest === "blocked" ? "not loaded here" : "not loaded yet")}
          links={addOnPages.filter((p) => p.owner === a.id).map((p) => ({ href: p.path.replace(/\/\*$/, ""), title: p.title }))}
          locked={locked}
          busy={removing}
          onRemove={() => remove("add-ons", a.id, a.name, addOns.reload)}
        />
      );
    }
    const p = item.page;
    return (
      <PageRow
        key={item.key}
        page={p}
        openable={!!runnable?.pages.some((r) => r.entry.id === p.id && r.status === "ok")}
        locked={locked}
        busy={removing}
        onRemove={() => remove("ext-pages", p.id, item.name, extPages.reload)}
      />
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <ReadOnlyNotice store={store} />
      {store.error && <Notice tone="danger">The list of extensions could not be read: {store.error}</Notice>}
      {addOns.error && <Notice tone="danger">The add-ons could not be read: {addOns.error}</Notice>}
      {extPages.error && <Notice tone="danger">The extension pages could not be read: {extPages.error}</Notice>}
      {removeError && <Notice tone="danger">{removeError}</Notice>}
      <SearchInput value={query} onChange={setQuery} label="Search what is installed" />
      {all.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show one kind">
          <Chip active={!chosen} count={total} onClick={() => setOnly("")}>
            All
          </Chip>
          {all.map((g) => (
            <Chip key={g.id} active={chosen === g.id} count={count(g.id)} onClick={() => setOnly(chosen === g.id ? "" : g.id)}>
              {g.label}
            </Chip>
          ))}
        </div>
      )}
      {shown.length === 0 && (
        <p className={cn("text-sm", kit.muted)} data-testid="nothing-installed">
          {query.trim() ? `Nothing installed matches "${query.trim()}".` : "Nothing is installed yet."}
        </p>
      )}
      {shown.map((g) => {
        // what came with the app is folded away until asked for: by its button, its chip or a search
        const folded = g.id === BUILT_IN && !showBuiltIn && !query.trim() && chosen !== BUILT_IN;
        return (
          <Section
            key={g.id}
            data-testid={`installed-group-${g.id}`}
            title={g.label}
            count={g.items.length}
            actions={
              g.id === BUILT_IN && !query.trim() && chosen !== BUILT_IN ? (
                <Button aria-expanded={!folded} onClick={() => setShowBuiltIn(folded)}>
                  {folded ? "Show" : "Hide"}
                </Button>
              ) : undefined
            }
            bodyClassName={folded ? "hidden" : undefined}
          >
            {folded ? null : g.items.map(row)}
          </Section>
        );
      })}
      <OperationDialog store={store} />
    </div>
  );
}
