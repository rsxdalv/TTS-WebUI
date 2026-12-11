import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { ExtensionsView } from "../launcher/ExtensionsView";

/**
 * /tools/platforms: what installs and engines run on: the platforms (the main Python environment, uv with its Python
 * and torch, the ONNX and audio.cpp runtimes), the system checks (git, ffmpeg, disk) and the disk the uv platform and
 * the wheel cache take. They were at the top of Installed; Installed keeps the extensions that run on them. Same
 * view as Installed, listing the other half of the entries; the system checks and the disk are control port only.
 */
const PlatformsPage = () => {
  return (
    <Template title="Platforms">
      <div className="flex w-full max-w-4xl flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          What engines and extensions run on. The extensions themselves are under{" "}
          <Link className="underline" to="/tools/installed">
            Installed
          </Link>
          .
        </p>
        <ExtensionsView scope="platforms" />
      </div>
    </Template>
  );
};

export default PlatformsPage;
