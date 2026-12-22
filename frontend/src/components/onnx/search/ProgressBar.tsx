/** A thin download bar; `value` is 0 to 1. */
export const ProgressBar = ({ value, label }: { value: number; label: string }) => {
  const percent = Math.round(value * 100);
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="block h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
    >
      <span className="block h-full bg-sky-600 transition-[width]" style={{ width: `${percent}%` }} />
    </span>
  );
};
