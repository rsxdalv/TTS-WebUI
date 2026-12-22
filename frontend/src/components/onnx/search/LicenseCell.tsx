import React from "react";
import { CircleHelpIcon, ExternalLinkIcon, ScaleIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { licenseInfo, licenseOrigin, SHERPA_DOCS, sourcePage } from "./licenses";
import { link, muted, popover } from "./styles";
import type { Entry } from "./types";

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className={`${link} inline-flex items-center gap-1 self-start`} href={href} target="_blank" rel="noreferrer">
    {children}
    <ExternalLinkIcon className="h-3 w-3" aria-hidden />
  </a>
);

/** The column is one icon wide: its name is for screen readers and the tooltip. */
export const LICENSE_HEADER = (
  <span title="License" className="inline-flex">
    <ScaleIcon className="h-3.5 w-3.5" aria-hidden />
    <span className="sr-only">License</span>
  </span>
);

const trigger =
  "inline-flex h-6 w-6 items-center justify-center rounded-sm hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:hover:bg-gray-800";

/** An icon: its tooltip names the license; a click says more and links to its text and to the model's page. */
export const LicenseCell = ({ entry }: { entry: Entry }) => {
  const info = entry.license ? licenseInfo(entry.license) : null;
  const huggingFace = entry.origin === "huggingface";
  const source = sourcePage(entry);
  const origin = info ? licenseOrigin(entry.license_source) : null;
  const label = info ? `License: ${info.name}` : "License not listed";
  const Icon = info ? ScaleIcon : CircleHelpIcon;
  const note = info
    ? info.note
    : huggingFace
      ? "The model card names no license. Check it before using the model."
      : "The sherpa-onnx releases do not state a license. Check the model's original project before using it.";
  return (
    <td className="pr-3 whitespace-nowrap">
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={`${trigger} ${info ? "" : `${muted} opacity-60`}`} title={label} aria-label={label}>
            <Icon className="h-4 w-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent className={popover}>
          <b>{info ? info.name : "No license listed"}</b>
          {note && <p>{note}</p>}
          {origin && (origin.href ? <Out href={origin.href}>{origin.text}</Out> : <p className={muted}>{origin.text}</p>)}
          {info?.url && <Out href={info.url}>{info.urlLabel ?? "License text"}</Out>}
          {source && <Out href={source.href}>{source.label}</Out>}
          {!info && !huggingFace && <Out href={SHERPA_DOCS}>sherpa-onnx model docs</Out>}
        </PopoverContent>
      </Popover>
    </td>
  );
};
