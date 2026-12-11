import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { Page, buttonClass } from "../../components/kit";
import { OnlyInstalledView } from "./onlyInstalled/OnlyInstalledView";

/** /tools/only-installed: strictly what is installed on this computer, with its actions. */
const OnlyInstalledPage = () => (
  <Template title="Only Installed">
    <Page
      title="Only Installed"
      description="What is on this computer: open it, update it or remove it."
      actions={
        <Link className={buttonClass("secondary")} to="/tools/merged-catalog">
          Find more
        </Link>
      }
    >
      <OnlyInstalledView />
    </Page>
  </Template>
);

export default OnlyInstalledPage;
