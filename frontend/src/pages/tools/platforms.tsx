import React from "react";
import { Page } from "../../components/kit";
import { Template } from "../../components/Template";
import { ExtensionsView } from "../launcher/ExtensionsView";
import { ListingNav } from "../launcher/ListingNav";

/**
 * /extensions/platforms: what installs and engines run on: the platforms (the main Python environment, uv with its Python
 * and torch, the ONNX and audio.cpp runtimes), the disk the uv platform and the wheel cache take, and the system checks
 * (git, ffmpeg, disk). They were at the top of Installed; Installed keeps the extensions that run on them. Same
 * view as Installed, listing the other half of the entries; the disk and the checks are disabled off the control port.
 */
const PlatformsPage = () => {
  return (
    <Template title="Platforms">
      <Page title="Platforms" description="What engines and extensions run on.">
        <ListingNav current="/extensions/platforms" />
        <ExtensionsView scope="platforms" />
      </Page>
    </Template>
  );
};

export default PlatformsPage;
