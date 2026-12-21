import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";
import type {
  CurrencyRef,
  CustomerOption,
  DocumentLine,
  DocumentLineInput,
  OwnerRef,
  Page,
  PaymentTermRef,
  ProductOption,
  TaxCodeOption,
} from "../sales/shared.tsx";

export type InvoiceStatus = "DRAFT" | "SENT" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "VOID";

export type InvoiceSaleCategoryCode =
  | "DSR"
  | "STM"
  | "REF"
  | "EXC"
  | "WEB"
  | "TEN"
  | "VND"
  | "CHN"
  | "INB"
  | "EVT"
  | "ACC"
  | "BDM";

export const INVOICE_SALE_CATEGORIES: Array<{ code: InvoiceSaleCategoryCode; name: string; description: string }> = [
  { code: "DSR", name: "Direct Sales", description: "Opportunity generated and closed directly by ITCS without referrals or tenders" },
  { code: "STM", name: "Sales Team Generated", description: "Lead originated, nurtured and matured by an ITCS salesperson" },
  { code: "REF", name: "Referral Partner Sale", description: "Business received through a referral partner, consultant or affiliate" },
  { code: "EXC", name: "Existing Customer Repeat Business", description: "Additional sale to an existing customer" },
  { code: "WEB", name: "Digital / Online Sale", description: "Lead generated through website, social media, digital marketing, LinkedIn, Google Ads etc." },
  { code: "TEN", name: "Tender / RFP Sale", description: "Sale won through government or private tendering process" },
  { code: "VND", name: "Vendor Referred Sale", description: "Opportunity referred by Microsoft, Dell, Fortinet, Veeam, HP, Lenovo, etc." },
  { code: "CHN", name: "Channel Partner Sale", description: "Sale closed through reseller, distributor, SI partner or alliance partner" },
  { code: "INB", name: "Inbound Inquiry", description: "Customer approached ITCS directly through phone, email or walk-in inquiry" },
  { code: "EVT", name: "Event / Exhibition Sale", description: "Lead generated from ITCN, seminars, roadshows, workshops, webinars or conferences" },
  { code: "ACC", name: "Account Management Sale", description: "Opportunity identified and closed by account manager within an assigned account" },
  { code: "BDM", name: "Strategic/Executive Sale", description: "CEO, Director, or senior management driven opportunity through relationships and networking" },
];

export type InvoiceNamingMode = "CINV_CATEGORY" | "STANDARD";

export const INVOICE_STATUSES: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"];

export const INVOICE_STATUS_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT: ["SENT", "VOID"],
  SENT: ["PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"],
  PARTIALLY_PAID: ["PAID", "OVERDUE", "VOID"],
  OVERDUE: ["PARTIALLY_PAID", "PAID", "VOID"],
  PAID: [],
  VOID: [],
};

export interface Invoice {
  id: string;
  organizationId: string;
  invoiceNumber: string;
  sourceSalesOrderId: string | null;
  customerId: string;
  contactId: string | null;
  opportunityId: string | null;
  resellerId?: string | null;
  ownerUserId: string;
  status: InvoiceStatus;
  saleCategory?: InvoiceSaleCategoryCode;
  namingMode?: InvoiceNamingMode;
  issueDate: string;
  dueDate: string | null;
  customerReference: string | null;
  currencyCode: string;
  exchangeRateToBase: string | null;
  baseCurrencyCode: string | null;
  paymentTermId: string | null;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  totalBase: string | null;
  cogsTotal: string;
  amountPaid: string;
  notes: string | null;
  terms: string | null;
  salesTaxSubmitted?: boolean;
  taxSubmissionDate?: string | null;
  taxExchangeRate?: string | null;
  internalNotes?: string | null;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  createdById: string;
  updatedById: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; customerNumber: string; displayName: string; email: string | null; status: string };
  contact?: { id: string; displayName: string; email: string | null } | null;
  opportunity?: { id: string; opportunityNumber: string; title: string; stage: string } | null;
  reseller?: { id: string; resellerNumber: string; displayName: string; defaultCommissionPercent: string | null } | null;
  sourceSalesOrder?: { id: string; salesOrderNumber: string; status: string; total: string } | null;
  owner?: OwnerRef | null;
  currency?: CurrencyRef | null;
  paymentTerm?: PaymentTermRef | null;
  lines?: DocumentLine[];
  whtExpenses?: Array<{ id: string; expenseNumber: string; total: string; status: string; expenseDate: string; notes: string | null }>;
  _count?: { lines: number };
}

export interface InvoiceFormOptions {
  customers: Array<CustomerOption & { resellerId?: string | null }>;
  owners: OwnerRef[];
  currencies: CurrencyRef[];
  paymentTerms: PaymentTermRef[];
  taxCodes: TaxCodeOption[];
  products: ProductOption[];
  salesOrders: Array<{ id: string; salesOrderNumber: string; customerId: string; currencyCode: string; total: string }>;
  resellers?: Array<{ id: string; resellerNumber: string; displayName: string; defaultCommissionPercent: string | null }>;
  statuses: Array<{ value: InvoiceStatus; label: string }>;
}

export interface InvoiceCreateWrite {
  customerId: string;
  resellerId?: string;
  sourceSalesOrderId?: string;
  ownerUserId?: string;
  issueDate?: string;
  dueDate?: string;
  customerReference?: string;
  currencyCode?: string;
  paymentTermId?: string;
  saleCategory?: InvoiceSaleCategoryCode;
  namingMode?: InvoiceNamingMode;
  notes?: string;
  terms?: string;
  salesTaxSubmitted?: boolean;
  taxSubmissionDate?: string;
  taxExchangeRate?: number;
  internalNotes?: string;
  lines: DocumentLineInput[];
}

export interface InvoiceUpdateWrite extends Partial<Omit<InvoiceCreateWrite, "lines">> {
  lines?: DocumentLineInput[];
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listInvoices(params: Record<string, string | number | boolean | undefined>): Promise<Page<Invoice>> {
  return data(http.get<ApiSuccess<Page<Invoice>>>("/api/v1/invoices", { params }));
}

export function getInvoiceFormOptions(): Promise<InvoiceFormOptions> {
  return data(http.get<ApiSuccess<InvoiceFormOptions>>("/api/v1/invoices/form-options"));
}

export function getInvoice(id: string): Promise<Invoice> {
  return data(http.get<ApiSuccess<Invoice>>(`/api/v1/invoices/${id}`));
}

export function createInvoice(body: InvoiceCreateWrite): Promise<Invoice> {
  return data(http.post("/api/v1/invoices", body));
}

export function updateInvoice(id: string, body: InvoiceUpdateWrite): Promise<Invoice> {
  return data(http.patch(`/api/v1/invoices/${id}`, body));
}

export function deleteInvoice(id: string): Promise<{ id: string }> {
  return data(http.delete(`/api/v1/invoices/${id}`));
}

export function restoreInvoice(id: string): Promise<Invoice> {
  return data(http.post(`/api/v1/invoices/${id}/restore`));
}

export function changeInvoiceStatus(
  id: string,
  body: { status: InvoiceStatus; amountPaid?: string },
): Promise<Invoice> {
  return data(http.post(`/api/v1/invoices/${id}/status`, body));
}
