import React from "react";
import { ExternalLinkIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { licenseInfo, SHERPA_DOCS, sourcePage } from "./licenses";
import { link, muted } from "./styles";
import type { Entry } from "./types";

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className={`${link} inline-flex items-center gap-1 self-start`} href={href} target="_blank" rel="noreferrer">
    {children}
    <ExternalLinkIcon className="h-3 w-3" aria-hidden />
  </a>
);

/** The license by its usual name; a click says more and links to its text and to the model's page. */
export const LicenseCell = ({ entry }: { entry: Entry }) => {
  const info = entry.license ? licenseInfo(entry.license) : null;
  const huggingFace = entry.origin === "huggingface";
  const source = sourcePage(entry);
  const note = info
    ? info.note
    : huggingFace
      ? "The model card names no license. Check it before using the model."
      : "The sherpa-onnx releases do not state a license. Check the model's original project before using it.";
  return (
    <td className="pr-3">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`text-left underline decoration-dotted underline-offset-2 ${info ? "" : muted}`}
            title="License details"
          >
            {info ? info.name : "not listed"}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 flex flex-col gap-2 text-sm">
          <b>{info ? info.name : "No license listed"}</b>
          {note && <p>{note}</p>}
          {info?.url && <Out href={info.url}>{info.urlLabel ?? "License text"}</Out>}
          {source && <Out href={source.href}>{source.label}</Out>}
          {!info && !huggingFace && <Out href={SHERPA_DOCS}>sherpa-onnx model docs</Out>}
        </PopoverContent>
      </Popover>
    </td>
  );
};
