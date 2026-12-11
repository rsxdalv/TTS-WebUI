import { Template } from "../../components/Template";
import { Page } from "../../components/kit";
import { ListingNav } from "../launcher/ListingNav";
import { OnlyInstalledView } from "./onlyInstalled/OnlyInstalledView";

/** /tools/only-installed: strictly what is installed on this computer, with its actions. */
const OnlyInstalledPage = () => (
  <Template title="Only Installed">
    <Page
      title="Only Installed"
      description="What is on this computer: open it, update it or remove it."
      actions={<ListingNav current="/tools/only-installed" />}
    >
      <OnlyInstalledView />
    </Page>
  </Template>
);

export default OnlyInstalledPage;
