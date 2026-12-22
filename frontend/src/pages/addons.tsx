import { Page } from "../components/kit";
import { Template } from "../components/Template";
import AddOnsSections from "./tools/AddOnsSections";

/** /add-ons (Extensions > Engines > Add-ons): the add-on modules and extension pages you have, to install from a folder, open or remove. They are also cards in the Catalog's results. */
const AddOnsPage = () => (
  <Template title="Add-ons">
    <Page title="Add-ons" description="Extra pages for the app: add-on modules (trusted code) and extension pages (sandboxed).">
      <AddOnsSections heading={false} />
    </Page>
  </Template>
);

export default AddOnsPage;
