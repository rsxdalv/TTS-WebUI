import React from "react";
import { Template } from "../../components/Template";
import { GPUDetails } from "../../components/menu/GPUStatus";

/**
 * Not in the menu any more: the GPU line at the bottom of the sidebar opens the
 * same details on every page. This route stays for old links.
 */
const GPUInfoPage = () => {
  return (
    <Template title="GPU Info">
      <div className="flex w-full max-w-md flex-col p-4">
        <GPUDetails />
      </div>
    </Template>
  );
};

export default GPUInfoPage;
