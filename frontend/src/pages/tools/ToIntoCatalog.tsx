import { Navigate, useLocation } from "react-router-dom";

/** Where an old listing address goes: the unified catalog, with its search and hash kept (and the Installed filter on for Installed and Only Installed). */
export const catalogTarget = (search: string, hash: string, installed: boolean) => {
  if (hash === "#add-ons") return "/add-ons"; // the add-ons part of the old Installed page is its own page now
  const params = new URLSearchParams(search);
  if (installed) params.set("installed", "1");
  const q = params.toString();
  return `/extensions/catalog${q ? `?${q}` : ""}${hash}`;
};

/** The old Installed, Only Installed and Extension Catalog addresses. */
export const ToIntoCatalog = ({ installed = false }: { installed?: boolean }) => {
  const { search, hash } = useLocation();
  return <Navigate to={catalogTarget(search, hash, installed)} replace />;
};

/** An address that moved under /extensions/: the same page there, with its search and hash kept. */
export const MovedTo = ({ to }: { to: string }) => {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
};
