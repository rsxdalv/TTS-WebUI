import { checkbox, checkboxLabel } from "./styles";
import type { FilterProps } from "./types";

/** The "known license only" filter (license_known=true, modelcatalog/license.go). */
export const LicenseKnownFilter = ({ filters, update }: FilterProps) => (
  <label className={`${checkboxLabel} whitespace-nowrap`} title="Only models that state a license. Most sherpa-onnx releases state none.">
    <input
      type="checkbox"
      className={checkbox}
      checked={filters.licenseKnown}
      onChange={(e) => update({ licenseKnown: e.target.checked })}
    />
    Known license only
  </label>
);
