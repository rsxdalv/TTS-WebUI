import React from "react";
import type { OnnxOptionField } from "../../functions/onnxRun";

const field = "border rounded-sm px-2 py-1 w-full bg-transparent";

/** One input per option of the chosen model; an empty one leaves the model's default. */
export const OnnxOptions = ({
  fields,
  values,
  onChange,
}: {
  fields: OnnxOptionField[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
}) => (
  <>
    {fields.map((f) => {
      const value = values[f.name] ?? "";
      return (
        <label key={f.name} className="flex flex-col gap-1">
          {f.label}
          {f.type === "choice" ? (
            <select className={field} value={value} onChange={(e) => onChange(f.name, e.target.value)}>
              <option value="">default</option>
              {f.choices!.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          ) : f.type === "lines" ? (
            <textarea className={field} rows={3} value={value} onChange={(e) => onChange(f.name, e.target.value)} />
          ) : (
            <input
              className={field}
              type={f.type}
              step={f.type === "number" ? "any" : undefined}
              min={f.type === "number" ? 0 : undefined}
              value={value}
              onChange={(e) => onChange(f.name, e.target.value)}
            />
          )}
          {f.hint && <span className="text-sm text-gray-600">{f.hint}</span>}
        </label>
      );
    })}
  </>
);
