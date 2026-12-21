import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export const RENEWAL_TYPES = [
  "SUBSCRIPTION",
  "LICENSE",
  "CONTRACT",
  "MAINTENANCE",
  "SUPPORT",
  "WARRANTY",
  "OTHER",
] as const;
export type RenewalType = (typeof RENEWAL_TYPES)[number];

export const RENEWAL_STATUSES = ["DRAFT", "ACTIVE", "RENEWED", "EXPIRED", "CANCELLED"] as const;
export type RenewalStatus = (typeof RENEWAL_STATUSES)[number];

export const RENEWAL_BILLING_CYCLES = [
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "ANNUAL",
  "BIENNIAL",
  "TRIENNIAL",
  "ONE_TIME",
] as const;
export type RenewalBillingCycle = (typeof RENEWAL_BILLING_CYCLES)[number];

export const RENEWAL_INITIAL_STATUSES: RenewalStatus[] = ["DRAFT", "ACTIVE"];

export const RENEWAL_STATUS_TRANSITIONS: Record<RenewalStatus, RenewalStatus[]> = {
  DRAFT: ["ACTIVE", "CANCELLED"],
  ACTIVE: ["RENEWED", "EXPIRED", "CANCELLED"],
  RENEWED: ["ACTIVE", "CANCELLED"],
  EXPIRED: ["ACTIVE", "CANCELLED"],
  CANCELLED: ["DRAFT"],
};

export interface RenewalUserRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface RenewalCustomerRef {
  id: string;
  customerNumber: string;
  displayName: string;
  email: string | null;
  currencyCode: string;
}

export interface RenewalContactRef {
  id: string;
  customerId: string;
  displayName: string;
  email: string | null;
  phone: string | null;
}

export interface RenewalProjectRef {
  id: string;
  projectNumber: string;
  name: string;
  status: string;
  customerId: string | null;
}

export interface RenewalProductRef {
  id: string;
  code: string;
  name: string;
}

export interface RenewalInvoiceRef {
  id: string;
  invoiceNumber: string;
  customerId: string;
  status: string;
  total: string;
}

export interface RenewalCurrencyRef {
  code: string;
  name: string;
}

export interface Renewal {
  id: string;
  organizationId: string;
  renewalNumber: string;
  title: string;
  description: string | null;
  type: RenewalType;
  status: RenewalStatus;
  customerId: string;
  contactId: string | null;
  projectId: string | null;
  productId: string | null;
  invoiceId: string | null;
  ownerUserId: string;
  currencyCode: string;
  quantity: string;
  unitPrice: string;
  totalValue: string;
  billingCycle: RenewalBillingCycle;
  startDate: string;
  expiryDate: string;
  noticeDays: number;
  autoRenew: boolean;
  lastRenewedAt: string | null;
  createdById: string;
  updatedById: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: RenewalUserRef | null;
  customer: { id: string; customerNumber: string; displayName: string } | null;
  contact: { id: string; displayName: string; email: string | null; phone: string | null } | null;
  project: { id: string; projectNumber: string; name: string; status: string } | null;
  product: RenewalProductRef | null;
  invoice: { id: string; invoiceNumber: string; status: string; total: string } | null;
}

export interface RenewalFormOptions {
  customers: RenewalCustomerRef[];
  contacts: RenewalContactRef[];
  projects: RenewalProjectRef[];
  products: RenewalProductRef[];
  invoices: RenewalInvoiceRef[];
  owners: RenewalUserRef[];
  currencies: RenewalCurrencyRef[];
  types: RenewalType[];
  statuses: RenewalStatus[];
  billingCycles: RenewalBillingCycle[];
}

export interface Page<T> {
  items: T[];
  pageInfo: { limit: number; hasNextPage: boolean; nextCursor: string | null };
}

export interface RenewalListParams {
  q?: string;
  status?: RenewalStatus;
  type?: RenewalType;
  customerId?: string;
  ownerUserId?: string;
  projectId?: string;
  expiring?: boolean;
  from?: string;
  to?: string;
  includeDeleted?: boolean;
  cursor?: string;
  limit?: number;
  sort?: "createdAt" | "title" | "expiryDate";
  order?: "asc" | "desc";
}

export interface RenewalCreateWrite {
  title: string;
  description?: string;
  type?: RenewalType;
  status?: RenewalStatus;
  customerId: string;
  contactId?: string;
  projectId?: string;
  productId?: string;
  invoiceId?: string;
  ownerUserId?: string;
  currencyCode?: string;
  quantity?: string;
  unitPrice?: string;
  billingCycle?: RenewalBillingCycle;
  startDate: string;
  expiryDate: string;
  noticeDays?: number;
  autoRenew?: boolean;
}

export interface RenewalInvoiceWrite {
  issueDate?: string;
  dueDate?: string;
  customerReference?: string;
  notes?: string;
  terms?: string;
}

export interface RenewalInvoiceResult {
  renewal: Renewal;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: string;
    total: string;
    currencyCode: string;
  };
}

export interface RenewalUpdateWrite {
  title?: string;
  description?: string | null;
  type?: RenewalType;
  status?: RenewalStatus;
  customerId?: string;
  contactId?: string | null;
  projectId?: string | null;
  productId?: string | null;
  invoiceId?: string | null;
  ownerUserId?: string;
  currencyCode?: string;
  quantity?: string;
  unitPrice?: string;
  billingCycle?: RenewalBillingCycle;
  startDate?: string;
  expiryDate?: string;
  noticeDays?: number;
  autoRenew?: boolean;
}

function data<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<T> {
  return promise.then((response) => response.data.data as T);
}

export function listRenewals(params: Record<string, string | number | boolean | undefined>): Promise<Page<Renewal>> {
  return data(http.get<ApiSuccess<Page<Renewal>>>("/api/v1/renewals", { params }));
}

export function getRenewalFormOptions(): Promise<RenewalFormOptions> {
  return data(http.get<ApiSuccess<RenewalFormOptions>>("/api/v1/renewals/form-options"));
}

export function getRenewal(id: string): Promise<Renewal> {
  return data(http.get<ApiSuccess<Renewal>>(`/api/v1/renewals/${id}`));
}

export function createRenewal(body: RenewalCreateWrite): Promise<Renewal> {
  return data(http.post("/api/v1/renewals", body));
}

export function updateRenewal(id: string, body: RenewalUpdateWrite): Promise<Renewal> {
  return data(http.patch(`/api/v1/renewals/${id}`, body));
}

export function changeRenewalStatus(id: string, status: RenewalStatus): Promise<Renewal> {
  return data(http.post(`/api/v1/renewals/${id}/status`, { status }));
}

export function createRenewalInvoice(id: string, body: RenewalInvoiceWrite): Promise<RenewalInvoiceResult> {
  return data(http.post(`/api/v1/renewals/${id}/invoice`, body));
}

export function deleteRenewal(id: string): Promise<{ id: string; deletedAt: string }> {
  return data(http.delete(`/api/v1/renewals/${id}`));
}

export interface RenewalAlertRunResult {
  checkedCount: number;
  tasksCreated: number;
  statusUpdated: number;
  alerts: Array<{
    id: string;
    renewalNumber: string;
    title: string;
    renewalType: string;
    expiryDate: string;
    customerName: string;
    ownerName: string;
    ownerEmail: string;
    amount: string;
    currencyCode: string;
  }>;
  createdTasks: Array<{
    renewalNumber: string;
    taskNumber: string;
    assignedTo: string;
    email: string;
  }>;
}

export function runRenewalAlerts(withinDays = 30): Promise<RenewalAlertRunResult> {
  return data(http.post("/api/v1/renewals/run-alerts", { withinDays }));
}
