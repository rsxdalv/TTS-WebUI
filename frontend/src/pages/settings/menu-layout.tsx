import React from "react";
import { Template } from "../../components/Template";
import { MenuLayoutSettings } from "../../components/settings/MenuLayoutSettings";

/** Settings > Menu layout as a page (the link of the other menu layouts; the sidebar layout opens it in the Settings window). */
const MenuLayoutPage = () => (
  <Template title="Menu layout">
    <div className="w-full p-4">
      <MenuLayoutSettings />
    </div>
  </Template>
);

export default MenuLayoutPage;
