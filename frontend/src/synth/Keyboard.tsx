import React from "react";

const BLACK = new Set([1, 3, 6, 8, 10]);
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

/** Two octaves from `from` (a C). Hold a key with the pointer, Space or Enter. */
export const Keyboard = ({
  from,
  onDown,
  onUp,
  disabled,
}: {
  from: number;
  onDown: (midi: number) => void;
  onUp: (midi: number) => void;
  disabled?: boolean;
}) => {
  const keys = Array.from({ length: 25 }, (_, i) => from + i);
  const white = keys.filter((k) => !BLACK.has(k % 12));
  const width = 100 / white.length;
  const key = (midi: number) => {
    const black = BLACK.has(midi % 12);
    const before = white.filter((k) => k < midi).length;
    return (
      <button
        key={midi}
        type="button"
        aria-label={noteName(midi)}
        title={noteName(midi)}
        disabled={disabled}
        onPointerDown={() => onDown(midi)}
        onPointerUp={() => onUp(midi)}
        onPointerLeave={() => onUp(midi)}
        onPointerCancel={() => onUp(midi)}
        onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && onDown(midi)}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && onUp(midi)}
        onBlur={() => onUp(midi)}
        className={
          black
            ? "absolute top-0 z-10 h-3/5 rounded-b border border-black bg-neutral-900 active:bg-neutral-600"
            : "absolute top-0 h-full rounded-b border border-neutral-400 bg-white active:bg-neutral-300"
        }
        style={
          black
            ? { left: `${before * width - width * 0.3}%`, width: `${width * 0.6}%` }
            : { left: `${before * width}%`, width: `${width}%` }
        }
      />
    );
  };
  return <div className="relative h-28 w-full touch-none select-none">{keys.map(key)}</div>;
};
