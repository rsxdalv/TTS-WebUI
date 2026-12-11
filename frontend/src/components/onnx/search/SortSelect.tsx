import { field } from "./styles";

/** The order of the results (sort=). */
export const SortSelect = ({ value, onChange }: { value: string; onChange: (sort: string) => void }) => (
  <select className={field} aria-label="Sort by" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="downloads">most downloaded</option>
    <option value="likes">most liked</option>
    <option value="name">name</option>
    <option value="size">smallest first</option>
    <option value="-size">largest first</option>
    <option value="updated">newest</option>
  </select>
);
