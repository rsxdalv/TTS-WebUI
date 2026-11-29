/** A file imported with the `?raw` suffix is its text. */
declare module "*?raw" {
  const text: string;
  export default text;
}
