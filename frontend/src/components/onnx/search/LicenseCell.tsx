import type { Entry } from "./types";

export const LicenseCell = ({ entry }: { entry: Entry }) => <td className="pr-3">{entry.license}</td>;
