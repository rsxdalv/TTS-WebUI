import React from "react";
import { Template } from "../../components/Template";
import Head from "@/shims/head";
import { ExtensionHuggingFaceCacheManager } from "../../components/ExtensionHuggingFaceCacheManager";
import { OwnerOnly } from "../../components/OwnerOnly";

const HuggingFaceCachePage = () => {
  return (
    <Template>
      <Head>
        <title>HuggingFace Cache - TTS WebUI</title>
      </Head>
      <div className="gap-y-4 p-4 flex w-full flex-col items-center">
        <OwnerOnly title="Hugging Face cache" what="what is stored on their computer">
          <ExtensionHuggingFaceCacheManager />
        </OwnerOnly>
      </div>
    </Template>
  );
};

export default HuggingFaceCachePage;
