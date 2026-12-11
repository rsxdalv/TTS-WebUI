import type { Entry } from "./types";

export const LanguageCell = ({ entry }: { entry: Entry }) => <td className="pr-3">{entry.language}</td>;
