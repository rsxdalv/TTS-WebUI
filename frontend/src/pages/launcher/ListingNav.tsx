import { Link } from "react-router-dom";
import { kit } from "../../components/kit";
import { cn } from "../../lib/utils";

const PAGES = [
  { to: "/extensions/catalog", label: "Catalog" },
  { to: "/extensions/platforms", label: "Platforms" },
] as const;

/** The pages that list extensions, as tabs: the current one is filled. */
export const ListingNav = ({ current }: { current: (typeof PAGES)[number]["to"] }) => (
  <nav aria-label="Extension lists" className={cn("flex flex-wrap gap-1 self-start rounded-lg p-1 shadow-sm", kit.edge, kit.surface)}>
    {PAGES.map((p) => (
      <Link
        key={p.to}
        to={p.to}
        aria-current={p.to === current ? "page" : undefined}
        className={cn(
          "rounded-md px-3 py-1 text-sm font-medium",
          p.to === current ? "bg-sky-700 text-white" : cn(kit.ink, "hover:bg-gray-100 dark:hover:bg-gray-700"),
          kit.focus,
        )}
      >
        {p.label}
      </Link>
    ))}
  </nav>
);
