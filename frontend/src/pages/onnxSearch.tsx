import React from "react";
import { PrivilegeNotice } from "../components/PrivilegeNotice";
import { Template } from "../components/Template";
import { useDetail } from "../components/onnx/search/detail";
import { DetailDrawer } from "../components/onnx/search/DetailDrawer";
import { DetailPanel } from "../components/onnx/search/DetailPanel";
import { Filters } from "../components/onnx/search/Filters";
import { InstallLog } from "../components/onnx/search/InstallLog";
import { Pagination } from "../components/onnx/search/Pagination";
import { NothingRunnable, ResultsSummary } from "../components/onnx/search/ResultsSummary";
import { ResultsTable } from "../components/onnx/search/ResultsTable";
import { RunsOnNote } from "../components/onnx/search/RunsOnNote";
import { SearchHeader } from "../components/onnx/search/SearchHeader";
import { errorColor } from "../components/onnx/search/styles";
import { rowKey, type Entry, type RowContext } from "../components/onnx/search/types";
import { useInstalls } from "../components/onnx/search/useInstalls";
import { useKeyboardNav } from "../components/onnx/search/useKeyboardNav";
import { useSearch } from "../components/onnx/search/useSearch";
import { usePrivileges } from "../functions/privileges";

/**
 * The ONNX model searcher: a page for the standalone catalog server
 * (core/cmd/onnx-models), which lists ONNX speech and audio models live from
 * the sherpa-onnx GitHub releases and Hugging Face's model search. The catalog is
 * part of this app's Go server (/api/go-data/onnx/catalog, see
 * core/cmd/onnx-models/README.md); a standalone `go run ./cmd/onnx-models` (in
 * core/) can be typed into the catalog field instead. The page's parts are in
 * components/onnx/search.
 */
const OnnxSearchPage = () => {
  const privileges = usePrivileges();
  const search = useSearch();
  const installs = useInstalls(search.setError);
  const { detail, openDetail, closeDetail } = useDetail(search.base, search.setError);
  const { result } = search;
  /** The row whose details are open. */
  const [selected, setSelected] = React.useState<Entry | null>(null);
  const { rowProps } = useKeyboardNav({ items: result?.items ?? [], onOpen: setSelected });

  const rows: RowContext = {
    installed: installs.installed,
    installing: installs.install?.state === "running",
    privileges,
    onInstall: installs.installModel,
    onRemove: installs.removeModel,
    onDetail: openDetail,
    install: installs.install,
    runnableOnly: search.filters.runnable,
    onOpen: setSelected,
    selectedKey: selected ? rowKey(selected) : null,
    rowProps,
  };

  return (
    <Template title="Onnx searcher">
      <div className="flex flex-col gap-4 p-4 w-full max-w-6xl">
        <SearchHeader />
        <PrivilegeNotice privileges={privileges} what="Installing models" />
        <Filters
          filters={search.filters}
          update={search.update}
          facets={search.facets}
          sources={result?.sources}
          server={search.server}
          onServer={search.setServer}
          onRefresh={search.refresh}
        />
        {search.error && <div className={`${errorColor} whitespace-pre-wrap`}>{search.error}</div>}
        {result && (
          <>
            <ResultsSummary result={result} />
            {result.total === 0 && search.filters.runnable && (
              <NothingRunnable onShowAll={() => search.update({ runnable: false })} />
            )}
            <RunsOnNote result={result} runnableOnly={search.filters.runnable} />
            <ResultsTable items={result.items} ctx={rows} sort={search.filters.sort} onSort={(sort) => search.update({ sort })} />
            <Pagination
              page={search.page}
              pageSize={search.pageSize}
              total={result.total}
              onPage={search.setPage}
              onPageSize={search.setPageSize}
            />
          </>
        )}
        <InstallLog install={installs.install} onCancel={installs.cancelInstall} onClose={installs.closeInstall} />
        <DetailDrawer entry={selected} ctx={rows} base={search.base} onClose={() => setSelected(null)} />
        <DetailPanel detail={detail} onClose={closeDetail} />
      </div>
    </Template>
  );
};

export default OnnxSearchPage;
