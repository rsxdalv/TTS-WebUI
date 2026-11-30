import React from "react";
import { Template } from "../../components/Template";
import { ExtensionJsonPanel } from "../../components/ExtensionJsonPanel";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";

/**
 * Add extension entries by pasting their JSON, and install them. The steps are
 * in ExtensionJsonPanel (shared with the Extension Catalog page).
 */
const CustomExtensionsPage = () => {
  const [text, setText] = React.useState("");
  const privileges = usePrivileges();
  return (
    <Template title="Custom Extensions Installer">
      <div className="flex w-full flex-col gap-3 p-4">
        <p className="text-sm">
          Paste one or more extension JSON objects below. They are validated and previewed, and
          can be added to <code>extensions.external.json</code> and installed right away.
        </p>
        <PrivilegeNotice privileges={privileges} what="Installing extensions" />
        <ExtensionJsonPanel text={text} setText={setText} />
      </div>
    </Template>
  );
};

export default CustomExtensionsPage;
