import React from "react";
import { marksOf } from "./precision";
import { PrecisionBadge } from "./PrecisionBadge";
import { SourceIcon } from "./SourceIcon";
import { StreamingBadge } from "./StreamingBadge";
import { link, muted, okColor } from "./styles";
import type { Entry } from "./types";

/**
 * The Name column. `variant`: the row is one build inside an opened stack. `toggle`: the control that opens
 * the stack, drawn before the name (StackRow passes it).
 *
 * A model shows its title ("Piper amy") with what marks the build after it ("medium, int8"). A stack's row does
 * too, since its size and Install are that one build's; the builds in an opened stack show only their marks.
 * The file or repo name is the hover text.
 */
export const NameCell = ({ entry: e, variant, toggle }: { entry: Entry; variant?: boolean; toggle?: React.ReactNode }) => {
  const file = e.name.replace(/\.tar\.bz2$/, "");
  const hf = e.origin === "huggingface";
  // an older standalone catalog server sends no title: show the name as it is
  const label = marksOf(e);
  const text = !e.title ? file : variant ? label || e.precision || "default" : e.title;
  const marks = e.title && !variant ? label || (toggle && !e.precision ? "default" : undefined) : undefined;
  return (
    <td className={`min-w-[12rem] break-words pr-3 ${variant ? "pl-6" : "pl-2"}`}>
      {toggle}
      {hf ? (
        <a className={link} href={e.url} target="_blank" rel="noreferrer" title={e.name}>
          {text}
        </a>
      ) : (
        <span title={file}>{text}</span>
      )}
      {marks && <span className={`ml-2 text-xs ${muted}`}>{marks}</span>}
      {e.pinned && <span className={`ml-2 ${okColor}`}>pinned</span>}
      <StreamingBadge entry={e} />
      <PrecisionBadge entry={e} />
      <SourceIcon entry={e} variant={variant} />
    </td>
  );
};
