import React from "react";
import { goGetJson } from "../../../functions/goData";
import { formatSize } from "./size";

/** GET /api/go-data/disk: the disk the app's data is on. */
export type Disk = { path: string; free: number; total: number; known: boolean };

/** One answer for every row; asked again after an install or a removal (refreshDisk). */
let disk: Disk | null = null;
let asked = false;
const listeners = new Set<() => void>();

const ask = () => {
  asked = true;
  goGetJson<Disk>("/api/go-data/disk")
    .then((d) => {
      disk = d;
      listeners.forEach((l) => l());
    })
    .catch(() => {
      asked = false; // no Go server: no warning, and the next row asks again
    });
};

export const refreshDisk = () => {
  if (asked) ask();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!asked) ask();
  return () => {
    listeners.delete(listener);
  };
};

export const useDisk = (): Disk | null =>
  React.useSyncExternalStore(
    subscribe,
    () => disk,
    () => null,
  );

const GiB = 1024 ** 3;
/** From this size an install is checked against what would be left afterwards. */
const LARGE = 300 * 1024 ** 2;
/**
 * Room an install needs at its peak, as a multiple of the download: the archive and its unpacked files are on
 * disk together. An estimate: the catalog does not list unpacked sizes.
 */
const PEAK = 2.5;
/** A large model that would leave less than this is worth a word. */
const SPARE = 5 * GiB;

/** Why installing `bytes` deserves a warning on this disk, or null. */
export const diskWarning = (bytes: number, d: Disk | null): { level: "full" | "low"; text: string } | null => {
  if (!d?.known || !(bytes > 0)) return null;
  const need = bytes * PEAK;
  const facts = `installing takes about ${formatSize(need)}, ${formatSize(d.free)} free`;
  if (d.free < need) return { level: "full", text: `Not enough disk space: ${facts}` };
  if (bytes >= LARGE && d.free - need < SPARE) return { level: "low", text: `Low disk space: ${facts}` };
  return null;
};
