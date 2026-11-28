import React from "react";
import { Template } from "../../components/Template";
import { ServerSettings } from "../../components/settings/ServerSettings";

/** Server settings as a page (the link of the other menu layouts; the sidebar layout opens it in the Settings window). */
const Page = () => (
  <Template title="Server settings">
    <div className="w-full p-4">
      <ServerSettings />
    </div>
  </Template>
);

export default Page;
