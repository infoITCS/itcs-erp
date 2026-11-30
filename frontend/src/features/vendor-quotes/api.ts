import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type { VendorOption } from "@/features/vendors/api.ts";
import type {
  CurrencyRef,
  DocumentLine,
  DocumentLineInput,
  OwnerRef,
  Page,
  PaymentTermRef,
  ProductOption,
  TaxCodeOption,
} from "../sales/shared.tsx";

export const VENDOR_QUOTE_PERMISSIONS = {
  read: "vendor-quotes:read",
  create: "vendor-quotes:create",
  update: "vendor-quotes:update",
  delete: "vendor-quotes:delete",
  approve: "vendor-quotes:approve",
} as const;

export type VendorQuoteStatus =
  | "DRAFT"
  | "SENT"
  | "ACCEPTED"
  | "REJECTED"
  | "CONVERTED"
  | "EXPIRED"
  | "CANCELLED";

export type VendorQuoteManualStatus = Extract<VendorQuoteStatus, "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CANCELLED">;

export const VENDOR_QUOTE_STATUSES: VendorQuoteStatus[] = [
  "DRAFT",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "CONVERTED",
  "EXPIRED",
  "CANCELLED",
];

export const VENDOR_QUOTE_MANUAL_STATUSES: VendorQuoteManualStatus[] = [
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
];

export const VENDOR_QUOTE_STATUS_LABELS: Record<VendorQuoteStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  CONVERTED: "Converted",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

export const VENDOR_QUOTE_STATUS_OPTIONS: Array<{ value: VendorQuoteStatus; label: string }> = VENDOR_QUOTE_STATUSES.map(
  (value) => ({ value, label: VENDOR_QUOTE_STATUS_LABELS[value] }),
);

export const VENDOR_QUOTE_STATUS_TRANSITIONS: Record<VendorQuoteStatus, VendorQuoteStatus[]> = {
  DRAFT: ["SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"],
  SENT: ["ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"],
  ACCEPTED: ["CONVERTED", "CANCELLED"],
  REJECTED: [],
  CONVERTED: [],
  EXPIRED: [],
  CANCELLED: [],
};

export interface VendorQuoteLine extends DocumentLine {
  expenseAccount?: string | null;
  isService?: boolean;
}

export interface VendorQuoteVendor {
  id: string;
  vendorNumber?: string | null;
  displayName?: string | null;
  name?: string;
  status?: string;
  currencyCode?: string;
}

export interface VendorQuote {
  id: string;
  organizationId?: string;
  quoteNumber?: string | null;
  vendorId: string;
  vendor?: VendorQuoteVendor | null;
  sourceVendorQuoteId?: string | null;
  sourceQuote?: { id: string; quoteNumber?: string | null; status: VendorQuoteStatus; total?: string } | null;
  convertedPurchaseOrderId?: string | null;
  convertedPurchaseOrder?: { id: string; purchaseOrderNumber?: string | null; status: string } | null;
  ownerUserId?: string | null;
  owner?: OwnerRef | null;
  status: VendorQuoteStatus;
  quoteDate: string;
  validUntil?: string | null;
  vendorReference?: string | null;
  currencyCode: string;
  exchangeRateToBase?: string | null;
  baseCurrencyCode?: string | null;
  paymentTermId?: string | null;
  paymentTerm?: PaymentTermRef | null;
  subtotal?: string;
  discountTotal?: string;
  taxTotal?: string;
  total: string;
  totalBase?: string;
  notes?: string | null;
  terms?: string | null;
  sentAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  cancelledAt?: string | null;
  createdById?: string;
  updatedById?: string;
  deletedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  lines?: VendorQuoteLine[];
  _count?: { lines?: number; duplicates?: number };
}

export interface VendorQuoteFormOptions {
  vendors: VendorOption[];
  products: ProductOption[];
  currencies: CurrencyRef[];
  paymentTerms: PaymentTermRef[];
  taxCodes: TaxCodeOption[];
  owners: OwnerRef[];
  quotes: Array<{ id: string; quoteNumber?: string | null; vendorId: string; status: VendorQuoteStatus; total?: string }>;
  statuses: Array<{ value: VendorQuoteStatus; label: string }>;
  transitions: Record<VendorQuoteStatus, VendorQuoteStatus[]>;
}

export interface VendorQuoteLineWrite extends DocumentLineInput {
  expenseAccount?: string;
  isService?: boolean;
}

export interface VendorQuoteWrite {
  vendorId: string;
  ownerUserId?: string;
  quoteDate?: string;
  validUntil?: string | null;
  vendorReference?: string | null;
  currencyCode?: string;
  paymentTermId?: string | null;
  notes?: string | null;
  terms?: string | null;
  lines: VendorQuoteLineWrite[];
}

export interface ConvertVendorQuoteWrite {
  ownerUserId?: string;
  orderDate?: string;
  expectedDeliveryDate?: string;
  vendorReference?: string;
  notes?: string;
  terms?: string;
}

export interface VendorQuoteConversionResult {
  id: string;
  purchaseOrderNumber?: string | null;
  status: string;
  vendorQuote: VendorQuote;
  purchaseOrder: unknown;
}

type ProductOptionApi = Omit<ProductOption, "taxCode"> & { taxCode?: string | { code?: string | null } | null };
type VendorOptionApi = Omit<VendorOption, "code"> & { code?: string | null; vendorNumber?: string | null };

function normalizeProductOption(product: ProductOptionApi): ProductOption {
  const taxCode = typeof product.taxCode === "string" ? product.taxCode : product.taxCode?.code ?? null;
  return { ...product, taxCode };
}

function normalizeVendorOption(vendor: VendorOptionApi): VendorOption {
  return { ...vendor, code: vendor.vendorNumber ?? vendor.code ?? null };
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listVendorQuotes(params: Record<string, string | number | boolean | undefined>): Promise<Page<VendorQuote>> {
  return data(http.get<ApiSuccess<Page<VendorQuote>>>("/api/v1/vendor-quotes", { params }));
}

export function getVendorQuoteFormOptions(): Promise<VendorQuoteFormOptions> {
  return data(http.get<ApiSuccess<VendorQuoteFormOptions>>("/api/v1/vendor-quotes/form-options")).then((options) => ({
    ...options,
    vendors: (options.vendors ?? []).map((vendor) => normalizeVendorOption(vendor as VendorOptionApi)),
    products: (options.products ?? []).map((product) => normalizeProductOption(product as ProductOptionApi)),
  }));
}

export function getVendorQuote(id: string): Promise<VendorQuote> {
  return data(http.get<ApiSuccess<VendorQuote>>(`/api/v1/vendor-quotes/${id}`));
}

export function createVendorQuote(body: VendorQuoteWrite): Promise<VendorQuote> {
  return data(http.post("/api/v1/vendor-quotes", body));
}

export function updateVendorQuote(id: string, body: Partial<VendorQuoteWrite>): Promise<VendorQuote> {
  return data(http.patch(`/api/v1/vendor-quotes/${id}`, body));
}

export function changeVendorQuoteStatus(
  id: string,
  status: VendorQuoteManualStatus,
  reason?: string,
): Promise<VendorQuote> {
  return data(http.post(`/api/v1/vendor-quotes/${id}/status`, { status, reason: reason || undefined }));
}

export function duplicateVendorQuote(id: string): Promise<VendorQuote> {
  return data(http.post(`/api/v1/vendor-quotes/${id}/duplicate`));
}

export function convertVendorQuote(id: string, body?: ConvertVendorQuoteWrite): Promise<VendorQuoteConversionResult> {
  return data(http.post(`/api/v1/vendor-quotes/${id}/convert`, body ?? {}));
}

export function deleteVendorQuote(id: string): Promise<{ id: string }> {
  return data(http.delete(`/api/v1/vendor-quotes/${id}`));
}

export function restoreVendorQuote(id: string): Promise<VendorQuote> {
  return data(http.post(`/api/v1/vendor-quotes/${id}/restore`));
}
