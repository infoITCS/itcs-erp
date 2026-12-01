import { Prisma } from "@prisma/client";
import { ValidationFailedError } from "../../common/errors/app-error";

export type DecimalInput = string | number | { toString(): string };

export function decimal(value: DecimalInput): Prisma.Decimal {
  return new Prisma.Decimal(value.toString());
}

export function fixed(value: DecimalInput): string {
  return decimal(value).toFixed(4);
}

export function sumAmounts(values: DecimalInput[]): Prisma.Decimal {
  return values.reduce<Prisma.Decimal>(
    (sum, value) => sum.add(decimal(value)),
    new Prisma.Decimal(0),
  );
}

export interface LineAmounts {
  debit: string;
  credit: string;
}

export interface BalanceTotals {
  debitTotal: string;
  creditTotal: string;
  difference: string;
}

export function balanceLines(lines: LineAmounts[]): BalanceTotals {
  const debitTotal = sumAmounts(lines.map((line) => line.debit));
  const creditTotal = sumAmounts(lines.map((line) => line.credit));
  return {
    debitTotal: debitTotal.toFixed(4),
    creditTotal: creditTotal.toFixed(4),
    difference: debitTotal.sub(creditTotal).toFixed(4),
  };
}

export function assertBalanced(lines: LineAmounts[]): BalanceTotals {
  const totals = balanceLines(lines);
  if (!decimal(totals.debitTotal).eq(decimal(totals.creditTotal))) {
    throw new ValidationFailedError({
      lines: ["Debit and credit totals must be equal before a journal can be posted"],
    });
  }
  if (decimal(totals.debitTotal).lte(0)) {
    throw new ValidationFailedError({ lines: ["A journal must have a non-zero total"] });
  }
  return totals;
}
