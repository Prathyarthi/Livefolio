export const REPORT_PERIODS = [30, 90, 365] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const PERIOD_LABELS: Record<ReportPeriod, string> = {
  30: "30 days",
  90: "90 days",
  365: "1 year",
};

export function parsePeriod(value: string | null | undefined): ReportPeriod {
  return REPORT_PERIODS.find((days) => String(days) === value) ?? 90;
}
