import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Page, kit } from "../../components/kit";
import { Template } from "../../components/Template";
import { cn } from "../../lib/utils";
import { ExtensionsView } from "../launcher/ExtensionsView";
import { ListingNav } from "../launcher/ListingNav";
import AddOnsSections, { ADD_ONS_ID } from "./AddOnsSections";

/**
 * /tools/installed: the one place to install, update, uninstall, enable and disable extensions (interface extensions,
 * decorators, ONNX and audio.cpp models), by what they run on (Python, ONNX, audio.cpp; the top rows of each, the rest
 * behind Show more; the ONNX group also has the models installed from the ONNX searcher), and under them Add-ons
 * (add-on modules and extension pages: AddOnsSections). The platforms the
 * extensions run on are on /tools/platforms; Only Installed and the Merged Catalog are the same list cut for using
 * and for discovering. Both ports show the same page; only the control port (the launcher's
 * /api/ext/*, behind its token cookie) can change it, and elsewhere the buttons are disabled with a notice that links
 * there (see pages/launcher/extensions).
 *
 * It replaces two pages that did the same: the Extension Installer's list and Extension Lists (/tools/extensions), which
 * ran a narrower install and uninstall of the same catalog without updates, requirements, GPU choice or audio.cpp builds.
 */
const InstalledPage = () => {
  const { hash, key } = useLocation();
  const [listed, setListed] = React.useState(false);
  // /tools/installed#add-ons (where /tools/add-ons goes) opens the page at the Add-ons part, once it is drawn: and again
  // when the list above it arrives and pushes it down. `key`: the jump link works a second time.
  React.useEffect(() => {
    if (hash !== `#${ADD_ONS_ID}`) return;
    const t = window.setTimeout(() => document.getElementById(ADD_ONS_ID)?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(t);
  }, [hash, key, listed]);
  return (
    <Template title="Installed">
      <Page
        title="Installed"
        description="Extensions and models by what they run on, installed ones first. Add-ons are at the end."
        actions={<ListingNav current="/tools/installed" />}
      >
        <ExtensionsView
          onListed={() => setListed(true)}
          jump={
            <Link className={cn("text-sm", kit.link)} to={`#${ADD_ONS_ID}`}>
              Add-ons ↓
            </Link>
          }
        />
        <AddOnsSections />
      </Page>
    </Template>
  );
};

export default InstalledPage;
