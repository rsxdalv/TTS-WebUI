/**
 * How far the running download is, read from the lines the Go side reports (onnx.go, fetch):
 * "Downloading <what> from <url>", then "<what>: 45% of 120 MB", then "Checksum matches …" and unpacking.
 * An install may download more than once (the engine, the model, what it depends on): the bar is per file.
 * undefined = nothing to measure.
 */
export const progressAfter = (line: string, before: number | undefined): number | undefined => {
  const percent = /: (\d{1,3})% of \d+ MB$/.exec(line);
  if (percent) return Math.min(100, Number(percent[1])) / 100;
  if (line.startsWith("Downloading ")) return 0;
  if (line.startsWith("Checksum matches")) return undefined;
  return before;
};
