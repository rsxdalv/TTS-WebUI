import { checkbox, checkboxLabel } from "./styles";

/** Whether the page starts with only the models this app can run. */
export const RUNNABLE_DEFAULT = true;

/** The "runnable" filter (runnable=true, modelcatalog/runnable.go): on, the models that run on "not yet" are left out. */
export const RunnableFilter = ({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) => (
  <label className={checkboxLabel} title="Only models this app can run: hides the ones that run on “not yet”">
    <input type="checkbox" className={checkbox} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    Runnable
  </label>
);
