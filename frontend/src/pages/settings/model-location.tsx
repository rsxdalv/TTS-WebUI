import React from "react";
import { Template } from "../../components/Template";
import { ModelLocationSettings } from "../../components/settings/ModelLocationSettings";

/** Model location as a page (the link of the other menu layouts; the sidebar layout opens it in the Settings window). */
const Page = () => (
  <Template title="Model location">
    <div className="w-full p-4">
      <ModelLocationSettings />
    </div>
  </Template>
);

export default Page;
