import React from "react";
import { Template } from "../../components/Template";
import { AppearanceSettings } from "../../components/settings/AppearanceSettings";

/** Appearance as a page (the link of the other menu layouts; the sidebar layout opens it in the Settings window). */
const Page = () => (
  <Template title="Appearance">
    <div className="w-full p-4">
      <AppearanceSettings />
    </div>
  </Template>
);

export default Page;
