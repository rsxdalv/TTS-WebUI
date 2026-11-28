import {
  ArrowRightLeftIcon,
  FileInputIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  Volume2Icon,
  type LucideIcon,
} from "lucide-react";
import type { NodeDef } from "../types";

/** One icon per node group (lucide, already in the app), shown on nodes and in the palette. */
export const CATEGORY_ICON: Record<NodeDef["category"], LucideIcon> = {
  Source: FileInputIcon,
  Generate: SparklesIcon,
  Convert: ArrowRightLeftIcon,
  Process: SlidersHorizontalIcon,
  Output: Volume2Icon,
};

export const CategoryIcon = ({
  category,
  className,
}: {
  category: NodeDef["category"];
  className?: string;
}) => {
  const Icon = CATEGORY_ICON[category];
  return <Icon aria-hidden className={className} />;
};
