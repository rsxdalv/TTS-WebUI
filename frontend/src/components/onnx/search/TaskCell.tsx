import type { Entry } from "./types";

export const TaskCell = ({ entry }: { entry: Entry }) => <td className="pr-3">{entry.task}</td>;
