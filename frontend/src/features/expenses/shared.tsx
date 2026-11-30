import { computeDocumentTotals as computeSalesDocumentTotals, formatMoney, round } from "../sales/shared.tsx";
import { numberValue } from "../purchasing/shared.tsx";
import type { ExpenseLineType } from "./api.ts";

export { formatMoney, numberValue, round };

export interface ExpenseLineDraft {
  key: string;
  description: string;
  categoryId?: string;
  lineType: ExpenseLineType;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxCodeId?: string;
  taxRate: string;
  expenseAccount?: string;
  receiptNumber?: string;
  receiptUrl?: string;
}

let lineCounter = 0;

export function emptyExpenseLine(): ExpenseLineDraft {
  lineCounter += 1;
  return {
    key: `line-${Date.now()}-${lineCounter}`,
    description: "",
    lineType: "EXPENSE",
    quantity: "1",
    unitPrice: "0",
    discountPercent: "0",
    taxRate: "0",
  };
}

export function computeDocumentTotals(
  lines: Array<{
    quantity: string;
    unitPrice: string;
    discountPercent?: string;
    taxRate?: string;
  }>,
) {
  return computeSalesDocumentTotals(lines);
}
