/** The license ids of the catalog (Hugging Face's tags: apache-2.0, cc-by-nc-4.0, …) for people. */
import type { Entry } from "./types";

export type License = {
  name: string;
  /** Where the license can be read; absent when the id does not say which text applies. */
  url?: string;
  /** What `url` is, when it explains the license and is not its text. */
  urlLabel?: string;
  note?: string;
};

const spdx = (id: string) => `https://spdx.org/licenses/${id}.html`;

const RAIL_NOTE = "Open to use, with limits on what the model may be used for.";

const KNOWN: Record<string, License> = {
  "apache-2.0": { name: "Apache 2.0", url: spdx("Apache-2.0") },
  mit: { name: "MIT", url: spdx("MIT") },
  "bsd-2-clause": { name: "BSD 2-Clause", url: spdx("BSD-2-Clause") },
  "bsd-3-clause": { name: "BSD 3-Clause", url: spdx("BSD-3-Clause") },
  "gpl-2.0": { name: "GPL 2.0", url: spdx("GPL-2.0-only") },
  "gpl-3.0": { name: "GPL 3.0", url: spdx("GPL-3.0-only") },
  "agpl-3.0": { name: "AGPL 3.0", url: spdx("AGPL-3.0-only") },
  "lgpl-2.1": { name: "LGPL 2.1", url: spdx("LGPL-2.1-only") },
  "lgpl-3.0": { name: "LGPL 3.0", url: spdx("LGPL-3.0-only") },
  "mpl-2.0": { name: "Mozilla 2.0", url: spdx("MPL-2.0") },
  "ms-pl": { name: "Microsoft Public License", url: spdx("MS-PL") },
  "bsl-1.0": { name: "Boost 1.0", url: spdx("BSL-1.0") },
  isc: { name: "ISC", url: spdx("ISC") },
  wtfpl: { name: "WTFPL", url: spdx("WTFPL") },
  unlicense: { name: "Unlicense", url: spdx("Unlicense") },
  "cc0-1.0": { name: "CC0 1.0 (public domain)", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  cc: { name: "Creative Commons", note: "The model card does not say which Creative Commons license." },
  openrail: { name: "OpenRAIL", url: "https://huggingface.co/blog/open_rail", urlLabel: "About OpenRAIL", note: RAIL_NOTE },
  "creativeml-openrail-m": { name: "CreativeML OpenRAIL-M", url: "https://huggingface.co/spaces/CompVis/stable-diffusion-license", note: RAIL_NOTE },
  "bigscience-openrail-m": { name: "BigScience OpenRAIL-M", url: "https://huggingface.co/spaces/bigscience/license", note: RAIL_NOTE },
  "openmdw-1.1": { name: "OpenMDW 1.1" },
  other: { name: "Custom license", note: "The model has its own terms: read them on the model card." },
  unknown: { name: "Unknown", note: "The model card says the license is unknown." },
};

/** cc-by-4.0, cc-by-nc-sa-3.0, … */
const CREATIVE_COMMONS = /^cc-(by(?:-nc)?(?:-sa|-nd)?)-(\d\.\d)$/;

const CC_TERMS: Record<string, string> = {
  by: "Credit the author.",
  nc: "Non-commercial use only.",
  sa: "Share changed versions under the same license.",
  nd: "Do not share changed versions.",
};

/** What is known of a license id; an id not listed here keeps its own spelling and gets no link. */
export const licenseInfo = (id: string): License => {
  const key = id.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(KNOWN, key)) return KNOWN[key];
  const cc = CREATIVE_COMMONS.exec(key);
  if (!cc) return { name: id };
  const [, terms, version] = cc;
  return {
    name: `CC ${terms.toUpperCase()} ${version}`,
    url: `https://creativecommons.org/licenses/${terms}/${version}/`,
    note: terms.split("-").map((t) => CC_TERMS[t]).join(" "),
  };
};

/** The readable name of a license id; the id itself when it is not known. */
export const licenseName = (id: string): string => licenseInfo(id).name;

/** Where a license the model's own source does not list came from (license_source: a model card's URL, or words). */
export const licenseOrigin = (source: string | undefined): { text: string; href?: string } | null => {
  if (!source) return null;
  const repo = /^https:\/\/huggingface\.co\/(.+)$/.exec(source);
  return repo ? { text: `As tagged on Hugging Face: ${repo[1]}`, href: source } : { text: `From ${source}` };
};

export const SHERPA_DOCS = "https://k2-fsa.github.io/sherpa/onnx/pretrained_models/index.html";

/** The page about a model: its Hugging Face card, or the GitHub release its file is in (never the download itself). */
export const sourcePage = (e: Pick<Entry, "origin" | "url">): { href: string; label: string } | null => {
  if (e.origin === "huggingface") return e.url ? { href: e.url, label: "Model card" } : null;
  const release = /^(https:\/\/github\.com\/[^/]+\/[^/]+\/releases)\/download\/([^/]+)\//.exec(e.url);
  return release ? { href: `${release[1]}/tag/${release[2]}`, label: "Release page" } : null;
};
