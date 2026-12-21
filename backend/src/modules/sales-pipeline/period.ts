import type { PipelinePeriod, PipelinePeriodType } from "./types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function utcDate(year: number, month: number, day = 1): Date {
  return new Date(Date.UTC(year, month, day));
}

export function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function todayIsoDate(now = new Date()): string {
  return isoDate(utcDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function parseAnchor(anchor: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchor);
  if (!match) {
    throw new Error("Invalid anchor date");
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = utcDate(year, month, day);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error("Invalid anchor date");
  }
  return parsed;
}

export function resolvePipelinePeriod(
  periodType: PipelinePeriodType,
  anchor?: string,
  now = new Date(),
): PipelinePeriod {
  const base = anchor ? parseAnchor(anchor) : parseAnchor(todayIsoDate(now));
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();

  if (periodType === "MONTH") {
    const from = utcDate(year, month);
    const to = utcDate(year, month + 1);
    return {
      periodType,
      anchor: isoDate(from),
      from: isoDate(from),
      to: isoDate(to),
      year,
      number: month + 1,
      label: `${MONTH_NAMES[month]} ${year}`,
      previousAnchor: isoDate(utcDate(year, month - 1)),
      nextAnchor: isoDate(to),
    };
  }

  if (periodType === "QUARTER") {
    const quarter = Math.floor(month / 3);
    const from = utcDate(year, quarter * 3);
    const to = utcDate(year, quarter * 3 + 3);
    return {
      periodType,
      anchor: isoDate(from),
      from: isoDate(from),
      to: isoDate(to),
      year,
      number: quarter + 1,
      label: `Q${quarter + 1} ${year}`,
      previousAnchor: isoDate(utcDate(year, quarter * 3 - 3)),
      nextAnchor: isoDate(to),
    };
  }

  const from = utcDate(year, 0);
  const to = utcDate(year + 1, 0);
  return {
    periodType,
    anchor: isoDate(from),
    from: isoDate(from),
    to: isoDate(to),
    year,
    number: 0,
    label: String(year),
    previousAnchor: isoDate(utcDate(year - 1, 0)),
    nextAnchor: isoDate(to),
  };
}

export function daysBetween(from: string, to: string): number {
  const start = parseAnchor(from).getTime();
  const end = parseAnchor(to).getTime();
  return Math.round((end - start) / 86_400_000);
}
