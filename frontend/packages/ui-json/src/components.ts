/**
 * The host components a page can place, as typed functions.
 *
 *   import { EnginePage, Slider, Show } from "@tts-webui/ui-json/components";
 *
 * They build nodes and nothing else; the host draws them. The vocabulary in
 * schema.ts is what `compile` enforces, these types are what the editor shows.
 */

import { type Action, type Json, type Node } from "./schema";
import { type Child, jsx } from "./jsx-runtime";

/** "ext:fn", "host:capability", "logic:fn", an object with args, or a list run in order. */
export type ActionProp = string | Action | Array<string | Action>;
export type OptionsProp = Array<string | { value: string | number; label?: string; icon?: string }> | string;

interface Kids {
  children?: Child;
}
interface Styled {
  className?: string;
}
interface InputProps extends Styled {
  /** The state field this input writes. */
  bind: string;
  label?: string;
  info?: string;
  disabled?: string;
  onChange?: ActionProp;
}

const comp =
  <P>(type: string) =>
  (props: P): Node =>
    jsx(type, props as Record<string, unknown>);

export const EnginePage = comp<
  Kids & { id: string; title: string; state?: Record<string, Json>; history?: string; output?: string }
>("EnginePage");

// control flow and data
export const Show = comp<Kids & { when: string }>("Show");
export const For = comp<Kids & { each: string; as: string; index?: string }>("For");
export const Match = comp<Kids & { value: string }>("Match");
export const Case = comp<Kids & { is: string }>("Case");
export const Default = comp<Kids>("Default");
export const Data = comp<{ id: string; source: string; deps?: string[] }>("Data");

// inputs
export const Slider = comp<
  InputProps & { min: number; max: number; step?: number; orientation?: "horizontal" | "vertical"; decimals?: number }
>("Slider");
export const NumberInput = comp<InputProps & { min?: number; max?: number; step?: number }>("NumberInput");
export const TextInput = comp<InputProps & { placeholder?: string }>("TextInput");
export const TextArea = comp<InputProps & { placeholder?: string; rows?: number }>("TextArea");
export const Select = comp<InputProps & { options: OptionsProp }>("Select");
export const Radio = comp<InputProps & { options: OptionsProp }>("Radio");
export const Toggle = comp<InputProps & { icon?: string }>("Toggle");
export const SeedInput = comp<InputProps & { randomBind?: string }>("SeedInput");
export const FileInput = comp<InputProps & { accept?: string }>("FileInput");
export const Button = comp<
  Kids &
    Styled & {
      onClick: ActionProp;
      /** A lucide icon name in kebab-case. */
      icon?: string;
      /** The tooltip. An icon-only button (no children) should have one. */
      title?: string;
      disabled?: string;
      variant?: "default" | "secondary" | "ghost" | "destructive";
    }
>("Button");

// display
export const Text = comp<Styled & { value: string }>("Text");
export const Markdown = comp<Styled & { value: string }>("Markdown");
export const Image = comp<Styled & { src: string; alt?: string }>("Image");
export const AudioOutput = comp<Styled & { value?: string; label?: string }>("AudioOutput");
export const History = comp<Styled & { filter?: string[]; labelKey?: string }>("History");
export const HyperParameters = comp<Styled>("HyperParameters");

// containers
export const Card = comp<Kids & Styled & { title?: string; description?: string }>("Card");
export const Group = comp<Kids & Styled & { title?: string }>("Group");
export const Accordion = comp<Kids & Styled & { title: string; open?: boolean }>("Accordion");
export const Tabs = comp<Kids & Styled & { bind?: string }>("Tabs");
export const Tab = comp<Kids & { id: string; label: string }>("Tab");
export const Separator = comp<Styled>("Separator");
