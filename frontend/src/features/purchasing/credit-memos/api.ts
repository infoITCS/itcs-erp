import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type {
  CurrencyRef,
  DocumentLine,
  DocumentLineInput,
  Page,
  ProductOption,
  TaxCodeOption,
} from "@/features/sales/shared.tsx";

export type VendorCreditMemoStatus = "DRAFT" | "POSTED" | "APPLIED" | "VOID";

export const VENDOR_CREDIT_MEMO_STATUSES: VendorCreditMemoStatus[] = ["DRAFT", "POSTED", "APPLIED", "VOID"];

export interface VendorCreditMemoApplication {
  id: string;
  vendorBillId: string;
  amount: string;
  appliedDate: string;
  notes: string | null;
  vendorBill: { id: string; billNumber: string; total: string; amountPaid: string; status: string };
}

export interface VendorCreditMemo {
  id: string;
  organizationId: string;
  creditMemoNumber: string;
  vendorId: string;
  vendorBillId: string | null;
  journalEntryId: string | null;
  creditDate: string;
  reason: string | null;
  vendorReference: string | null;
  currencyCode: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  appliedAmount: string;
  returnInventory: boolean;
  notes: string | null;
  status: VendorCreditMemoStatus;
  postedAt: string | null;
  voidedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  vendor?: { id: string; vendorNumber: string; name: string; displayName: string | null; email?: string | null };
  vendorBill?: { id: string; billNumber: string; status: string; total: string; amountPaid: string } | null;
  journalEntry?: { id: string; entryNumber: string; status: string } | null;
  lines?: DocumentLine[];
  applications?: VendorCreditMemoApplication[];
  _count?: { lines: number; applications: number };
}

export interface VendorCreditMemoFormOptions {
  vendors: Array<{
    id: string;
    vendorNumber: string;
    name: string;
    displayName: string | null;
    currencyCode: string;
  }>;
  bills: Array<{
    id: string;
    billNumber: string;
    vendorId: string;
    currencyCode: string;
    total: string;
    amountPaid: string;
    balance: string;
    status: string;
  }>;
  products: ProductOption[];
  taxCodes: TaxCodeOption[];
  currencies: CurrencyRef[];
}

export interface VendorCreditMemoWrite {
  vendorId: string;
  vendorBillId?: string;
  creditDate?: string;
  reason?: string;
  vendorReference?: string;
  currencyCode?: string;
  returnInventory?: boolean;
  notes?: string;
  lines: DocumentLineInput[];
}

function unwrap<T>(response: { data: ApiSuccess<T> }): T {
  if (response.data.data === undefined) {
    throw new Error(response.data.message || "Unexpected empty response");
  }
  return response.data.data;
}

export async function listVendorCreditMemos(params: Record<string, string | number | undefined>) {
  return unwrap(await http.get<ApiSuccess<Page<VendorCreditMemo>>>("/api/v1/vendor-credit-memos", { params }));
}

export async function getVendorCreditMemoFormOptions() {
  return unwrap(await http.get<ApiSuccess<VendorCreditMemoFormOptions>>("/api/v1/vendor-credit-memos/form-options"));
}

export async function getVendorCreditMemo(id: string) {
  return unwrap(await http.get<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}`));
}

export async function createVendorCreditMemo(payload: VendorCreditMemoWrite) {
  return unwrap(await http.post<ApiSuccess<VendorCreditMemo>>("/api/v1/vendor-credit-memos", payload));
}

export async function updateVendorCreditMemo(id: string, payload: Partial<VendorCreditMemoWrite>) {
  return unwrap(await http.patch<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}`, payload));
}

export async function postVendorCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}/post`));
}

export async function applyVendorCreditMemo(
  id: string,
  payload: { vendorBillId: string; amount: string; appliedDate?: string; notes?: string },
) {
  return unwrap(await http.post<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}/apply`, payload));
}

export async function voidVendorCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}/void`));
}

export async function deleteVendorCreditMemo(id: string) {
  return unwrap(await http.delete<ApiSuccess<{ id: string }>>(`/api/v1/vendor-credit-memos/${id}`));
}

export async function restoreVendorCreditMemo(id: string) {
  return unwrap(await http.post<ApiSuccess<VendorCreditMemo>>(`/api/v1/vendor-credit-memos/${id}/restore`));
}
