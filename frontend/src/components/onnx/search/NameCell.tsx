import React from "react";
import { link, muted, okColor } from "./styles";
import type { Entry } from "./types";

/**
 * The Name column. `variant`: the row is one build inside an opened stack. `toggle`: the control that opens
 * the stack, drawn before the name (StackRow passes it).
 */
export const NameCell = ({ entry: e, variant, toggle }: { entry: Entry; variant?: boolean; toggle?: React.ReactNode }) => {
  const name = e.name.replace(/\.tar\.bz2$/, "");
  return (
    <td className={`py-1 pr-3 break-all ${variant ? "pl-5" : ""}`}>
      {toggle}
      {e.origin === "huggingface" ? (
        <a className={link} href={e.url} target="_blank" rel="noreferrer">
          {name}
        </a>
      ) : (
        name
      )}
      {e.pinned && <span className={`ml-2 ${okColor}`}>pinned</span>}
      {e.origin === "huggingface" && <span className={`ml-2 ${muted}`}>HF</span>}
    </td>
  );
};
