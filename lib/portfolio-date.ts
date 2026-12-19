export const DATE_PRECISIONS = ["year", "month", "day"] as const;

export type DatePrecision = (typeof DATE_PRECISIONS)[number];

/** Stored as an end-date precision when the resume or user says the entry is ongoing. */
export const PRESENT = "present";

export type EndDatePrecision = DatePrecision | typeof PRESENT;

export function isDatePrecision(value: unknown): value is DatePrecision {
  return value === "year" || value === "month" || value === "day";
}

export function inferDatePrecision(
  dateStr: string | null | undefined,
): DatePrecision | null {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCMonth() === 0 && date.getUTCDate() === 1) return "year";
  if (date.getUTCDate() === 1) return "month";
  return "day";
}

export function normalizeDatePrecision(
  value: unknown,
  dateStr: string | null | undefined,
): DatePrecision | null {
  if (!dateStr) return null;
  if (isDatePrecision(value)) return value;
  return inferDatePrecision(dateStr);
}

export function normalizeEndDatePrecision(
  value: unknown,
  dateStr: string | null | undefined,
): EndDatePrecision | null {
  if (!dateStr) return value === PRESENT ? PRESENT : null;
  return normalizeDatePrecision(value, dateStr);
}

export function precisionForManualDate(
  nextDate: string | null | undefined,
  previousDate?: string | null,
  previousPrecision?: string | null,
): DatePrecision | null {
  if (!nextDate) return null;
  const previous = previousDate ? previousDate.substring(0, 10) : "";
  const next = nextDate.substring(0, 10);
  if (previous && next === previous && isDatePrecision(previousPrecision)) {
    return previousPrecision;
  }
  return "day";
}

/**
 * Rows saved before precision existed: January 1 meant a year, anything else
 * month and year.
 */
function resolveDisplayPrecision(
  dateStr: string,
  precision?: string | null,
): DatePrecision {
  if (isDatePrecision(precision)) return precision;
  return inferDatePrecision(dateStr) === "year" ? "year" : "month";
}

/**
 * True only when the entry is explicitly ongoing (resume or user said so).
 * Rows saved before precision existed (no precision at all) keep the old
 * behaviour: a start date with no end date means ongoing.
 */
export function isOngoing(
  start: string | null | undefined,
  end: string | null | undefined,
  startPrecision?: string | null,
  endPrecision?: string | null,
): boolean {
  if (end) return false;
  if (endPrecision === PRESENT) return true;
  return Boolean(start) && startPrecision == null && endPrecision == null;
}

/**
 * A single point in time for arithmetic. Year-only dates resolve to the middle
 * of the year and month-only dates to the middle of the month, so a missing
 * month or day never pushes a result a full year either way.
 */
export function approximateDateMs(
  dateStr: string | null | undefined,
  precision?: string | null,
): number | null {
  if (!dateStr) return null;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return null;
  const resolved = resolveDisplayPrecision(dateStr, precision);
  const year = date.getUTCFullYear();
  if (resolved === "year") return Date.UTC(year, 6, 1);
  if (resolved === "month") return Date.UTC(year, date.getUTCMonth(), 15);
  return date.getTime();
}

/**
 * Length of a dated range in ms, or null when it can't be known: no start, or
 * an end date that was never entered and isn't marked ongoing.
 */
export function estimateRangeMs(
  start: string | null | undefined,
  end: string | null | undefined,
  startPrecision?: string | null,
  endPrecision?: string | null,
  now: number = Date.now(),
): number | null {
  const startMs = approximateDateMs(start, startPrecision);
  if (startMs == null) return null;
  const endMs = end
    ? approximateDateMs(end, endPrecision)
    : isOngoing(start, end, startPrecision, endPrecision)
      ? now
      : null;
  if (endMs == null || endMs < startMs) return null;
  return endMs - startMs;
}

/**
 * "2 yrs 3 mos" label. Only returned when both ends were entered with at least
 * month detail (or the entry is ongoing), so it never shows a duration that
 * the user did not actually provide.
 */
export function formatTenure(
  start: string | null | undefined,
  end: string | null | undefined,
  startPrecision?: string | null,
  endPrecision?: string | null,
  now: Date = new Date(),
): string {
  if (!start) return "";
  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return "";
  if (resolveDisplayPrecision(start, startPrecision) === "year") return "";

  let endDate: Date;
  if (end) {
    endDate = new Date(end);
    if (Number.isNaN(endDate.getTime())) return "";
    if (resolveDisplayPrecision(end, endPrecision) === "year") return "";
  } else if (isOngoing(start, end, startPrecision, endPrecision)) {
    endDate = now;
  } else {
    return "";
  }

  let totalMonths =
    (endDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12 +
    (endDate.getUTCMonth() - startDate.getUTCMonth());
  if (totalMonths <= 0) totalMonths = 1;

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  return [
    years > 0 ? `${years} yr${years > 1 ? "s" : ""}` : "",
    months > 0 ? `${months} mo${months > 1 ? "s" : ""}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function formatPortfolioDate(
  dateStr: string | null | undefined,
  precision?: string | null,
): string {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";

  const resolved = resolveDisplayPrecision(dateStr, precision);

  if (resolved === "year") return String(date.getUTCFullYear());
  return date.toLocaleDateString("en-US", {
    ...(resolved === "day" ? { day: "numeric" } : {}),
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatPortfolioDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
  startPrecision?: string | null,
  endPrecision?: string | null,
): string {
  const startFormatted = start ? formatPortfolioDate(start, startPrecision) : "";
  const endFormatted = end
    ? formatPortfolioDate(end, endPrecision)
    : isOngoing(startFormatted ? start : null, end, startPrecision, endPrecision)
      ? "Present"
      : "";

  if (startFormatted && endFormatted) return `${startFormatted} - ${endFormatted}`;
  return startFormatted || endFormatted;
}

export const formatDate = formatPortfolioDate;
export const formatDateRange = formatPortfolioDateRange;
