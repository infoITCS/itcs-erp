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

export type CreditMemoStatus = "DRAFT" | "POSTED" | "APPLIED" | "VOID";

export const CREDIT_MEMO_STATUSES: CreditMemoStatus[] = ["DRAFT", "POSTED", "APPLIED", "VOID"];

export interface CreditMemoApplication {
  id: string;
  invoiceId: string;
  amount: string;
  appliedDate: string;
  notes: string | null;
  invoice: { id: string; invoiceNumber: string; total: string; amountPaid: string; status: string };
}

export interface CreditMemo {
  id: string;
  organizationId: string;
  creditMemoNumber: string;
  customerId: string;
  invoiceId: string | null;
  projectId: string | null;
  journalEntryId: string | null;
  creditDate: string;
  reason: string | null;
  reference: string | null;
  currencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  appliedAmount: string;
  restockInventory: boolean;
  notes: string | null;
  status: CreditMemoStatus;
  postedAt: string | null;
  voidedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  customer?: { id: string; customerNumber: string; displayName: string; email?: string | null };
  invoice?: { id: string; invoiceNumber: string; status: string; total: string; amountPaid: string } | null;
  journalEntry?: { id: string; entryNumber: string; status: string } | null;
  lines?: DocumentLine[];
  applications?: CreditMemoApplication[];
  _count?: { lines: number; applications: number };
}

export interface CreditMemoFormOptions {
  customers: CustomerOption[];
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    customerId: string;
    currencyCode: string;
    total: string;
    amountPaid: string;
    balance: string;
    status: string;
  }>;
  products: ProductOption[];
  taxCodes: TaxCodeOption[];
  currencies: CurrencyRef[];
  projects: Array<{ id: string; projectNumber: string; name: string; customerId: string | null }>;
}

export interface CreditMemoWrite {
  customerId: string;
  invoiceId?: string;
  projectId?: string;
  creditDate?: string;
  reason?: string;
  reference?: string;
  currencyCode?: string;
  restockInventory?: boolean;
  notes?: string;
  lines: DocumentLineInput[];
}

function unwrap<T>(response: { data: ApiSuccess<T> }): T {
  if (response.data.data === undefined) {
    throw new Error(response.data.message || "Unexpected empty response");
  }
  return response.data.data;
}

export async function listCreditMemos(params: Record<string, string | number | undefined>) {
  return unwrap(await http.get<ApiSuccess<Page<CreditMemo>>>("/api/v1/credit-memos", { params }));
}

export async function getCreditMemoFormOptions() {
  return unwrap(await http.get<ApiSuccess<CreditMemoFormOptions>>("/api/v1/credit-memos/form-options"));
}

export async function getCreditMemo(id: string) {
  return unwrap(await http.get<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}`));
}

export async function createCreditMemo(payload: CreditMemoWrite) {
  return unwrap(await http.post<ApiSuccess<CreditMemo>>("/api/v1/credit-memos", payload));
}

export async function updateCreditMemo(id: string, payload: Partial<CreditMemoWrite>) {
  return unwrap(await http.patch<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}`, payload));
}

export async function postCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}/post`));
}

export async function applyCreditMemo(
  id: string,
  payload: { invoiceId: string; amount: string; appliedDate?: string; notes?: string },
) {
  return unwrap(await http.post<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}/apply`, payload));
}

export async function voidCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}/void`));
}

export async function deleteCreditMemo(id: string) {
  return unwrap(await http.delete<ApiSuccess<{ id: string }>>(`/api/v1/credit-memos/${id}`));
}

export async function restoreCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<CreditMemo>>(`/api/v1/credit-memos/${id}/restore`));
}
