/** The date a catalog entry was last updated. The Go side sends "0001-01-01T00:00:00Z" for "not known". */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const parse = (iso: string | undefined): Date | undefined => {
  const d = new Date(iso ?? "");
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? undefined : d;
};

/** Short form for the column, month and year: "Mar 2025". "" when not known. */
export const formatMonth = (iso: string | undefined): string => {
  const d = parse(iso);
  return d ? `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "";
};

/** The full day, for a tooltip: "2025-03-14". "" when not known. */
export const formatDay = (iso: string | undefined): string => parse(iso)?.toISOString().slice(0, 10) ?? "";
