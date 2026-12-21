import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type {
  CurrencyRef,
  CustomerOption,
  DocumentLine,
  DocumentLineInput,
  Page,
  ProductOption,
  TaxCodeOption,
} from "../sales/shared.tsx";
import type { PaymentMethod } from "../payments/api.ts";

export type SalesReceiptStatus = "DRAFT" | "POSTED" | "VOID";

export const SALES_RECEIPT_STATUSES: SalesReceiptStatus[] = ["DRAFT", "POSTED", "VOID"];

export interface SalesReceipt {
  id: string;
  organizationId: string;
  receiptNumber: string;
  customerId: string;
  projectId: string | null;
  bankAccountId: string | null;
  journalEntryId: string | null;
  receiptDate: string;
  method: PaymentMethod;
  reference: string | null;
  currencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  notes: string | null;
  status: SalesReceiptStatus;
  postedAt: string | null;
  voidedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  customer?: { id: string; customerNumber: string; displayName: string; email?: string | null };
  bankAccount?: { id: string; name: string; bankName: string; accountNumber: string; currencyCode: string } | null;
  journalEntry?: { id: string; entryNumber: string; status: string } | null;
  lines?: DocumentLine[];
  _count?: { lines: number };
}

export interface SalesReceiptFormOptions {
  customers: CustomerOption[];
  products: ProductOption[];
  taxCodes: TaxCodeOption[];
  currencies: CurrencyRef[];
  bankAccounts: Array<{ id: string; name: string; bankName: string; accountNumber: string; currencyCode: string }>;
  projects: Array<{ id: string; projectNumber: string; name: string; customerId: string | null }>;
}

export interface SalesReceiptWrite {
  customerId: string;
  projectId?: string;
  bankAccountId?: string;
  receiptDate?: string;
  method: PaymentMethod;
  reference?: string;
  currencyCode?: string;
  notes?: string;
  lines: DocumentLineInput[];
}

function unwrap<T>(response: { data: ApiSuccess<T> }): T {
  if (response.data.data === undefined) {
    throw new Error(response.data.message || "Unexpected empty response");
  }
  return response.data.data;
}

export async function listSalesReceipts(params: Record<string, string | number | undefined>) {
  return unwrap(await http.get<ApiSuccess<Page<SalesReceipt>>>("/api/v1/sales-receipts", { params }));
}

export async function getSalesReceiptFormOptions() {
  return unwrap(await http.get<ApiSuccess<SalesReceiptFormOptions>>("/api/v1/sales-receipts/form-options"));
}

export async function getSalesReceipt(id: string) {
  return unwrap(await http.get<ApiSuccess<SalesReceipt>>(`/api/v1/sales-receipts/${id}`));
}

export async function createSalesReceipt(payload: SalesReceiptWrite) {
  return unwrap(await http.post<ApiSuccess<SalesReceipt>>("/api/v1/sales-receipts", payload));
}

export async function updateSalesReceipt(id: string, payload: Partial<SalesReceiptWrite>) {
  return unwrap(await http.patch<ApiSuccess<SalesReceipt>>(`/api/v1/sales-receipts/${id}`, payload));
}

export async function postSalesReceipt(id: string) {
  return unwrap(await http.post<ApiSuccess<SalesReceipt>>(`/api/v1/sales-receipts/${id}/post`));
}

export async function voidSalesReceipt(id: string) {
  return unwrap(await http.post<ApiSuccess<SalesReceipt>>(`/api/v1/sales-receipts/${id}/void`));
}

export async function deleteSalesReceipt(id: string) {
  return unwrap(await http.delete<ApiSuccess<{ id: string }>>(`/api/v1/sales-receipts/${id}`));
}

export async function restoreSalesReceipt(id: string) {
  return unwrap(await http.post<ApiSuccess<SalesReceipt>>(`/api/v1/sales-receipts/${id}/restore`));
}
