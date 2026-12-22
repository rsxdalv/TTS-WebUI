/** The labelled controls the parameter sections of the API Config page repeat. */
import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

export const SliderField = ({
  id,
  label,
  value,
  shown = value,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  /** The text in the label, where it is not the number itself. */
  shown?: React.ReactNode;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) => (
  <div className="space-y-2">
    <Label htmlFor={id}>
      {label} ({shown})
    </Label>
    <Slider
      id={id}
      min={min}
      max={max}
      step={step}
      value={[value]}
      onValueChange={([next]) => onChange(next)}
    />
  </div>
);

export const SelectField = ({
  id,
  label,
  placeholder,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** The SelectItems. */
  children: React.ReactNode;
}) => (
  <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  </div>
);

/** One SelectItem for each value, shown as it is. */
export const selectItems = (values: string[]) =>
  values.map((value) => (
    <SelectItem key={value} value={value}>
      {value}
    </SelectItem>
  ));

export const InputField = ({
  id,
  label,
  type,
  value,
  onChange,
}: {
  id: string;
  label: string;
  type?: string;
  value: string | number;
  onChange: (value: string) => void;
}) => (
  <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <Input
      id={id}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);
