import { Template } from "../components/Template";
import { ExtPagesSection } from "./ExtPagesSection";

/**
 * /tools/extension-pages: kept only so the route in routes.tsx still resolves until the menu piece redirects it to
 * /tools/add-ons, where the Extension pages section now lives (add_ons.tsx). Delete with that route.
 */
export default function ExtPagesList() {
  return (
    <Template title="Extension pages">
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <ExtPagesSection />
      </div>
    </Template>
  );
}
