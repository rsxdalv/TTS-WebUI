import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { ENGINES_PATH, ENGINE_PREFIX, enginePageHref } from "../../functions/enginePath";

/**
 * The old addresses of an engine's page, /tools/engine/<name> and /tools/engine?pkg=<package>, go to /python/<name>
 * (a bookmark, a link saved in a generation's metadata).
 */
const LegacyEngineRedirect = () => {
  const slug = useParams().slug;
  const queryPkg = useSearchParams()[0].get("pkg");
  const pkg = slug ? ENGINE_PREFIX + slug : (queryPkg ?? "");
  return <Navigate to={pkg ? enginePageHref(pkg) : ENGINES_PATH} replace />;
};

export default LegacyEngineRedirect;
