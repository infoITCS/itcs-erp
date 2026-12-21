import { ValidationFailedError } from "../../common/errors/app-error";

export const INVOICES_MODULE = "invoices" as const;

export const INVOICE_SALE_CATEGORIES = [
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
] as const;

export const INVOICE_SALE_CATEGORY_CODES = [
  "DSR",
  "STM",
  "REF",
  "EXC",
  "WEB",
  "TEN",
  "VND",
  "CHN",
  "INB",
  "EVT",
  "ACC",
  "BDM",
] as const;
export type InvoiceSaleCategoryCode = (typeof INVOICE_SALE_CATEGORY_CODES)[number];

export const INVOICE_NAMING_MODES = ["CINV_CATEGORY", "STANDARD"] as const;
export type InvoiceNamingMode = (typeof INVOICE_NAMING_MODES)[number];

export const INVOICE_STATUSES = [
  "DRAFT",
  "SENT",
  "PARTIALLY_PAID",
  "PAID",
  "OVERDUE",
  "VOID",
] as const;
export type InvoiceStatusValue = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_TRANSITIONS: Record<InvoiceStatusValue, readonly InvoiceStatusValue[]> = {
  DRAFT: ["SENT", "VOID"],
  SENT: ["PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"],
  PARTIALLY_PAID: ["PAID", "OVERDUE", "VOID"],
  OVERDUE: ["PARTIALLY_PAID", "PAID", "VOID"],
  PAID: [],
  VOID: [],
};

export const INVOICE_MANUAL_STATUSES = ["SENT", "PARTIALLY_PAID", "PAID", "OVERDUE", "VOID"] as const;
export type InvoiceManualStatus = (typeof INVOICE_MANUAL_STATUSES)[number];

export const INVOICE_STATUS_LABELS: Record<InvoiceStatusValue, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  VOID: "Void",
};

export function assertInvoiceTransition(current: InvoiceStatusValue, next: InvoiceStatusValue): void {
  if (!INVOICE_STATUS_TRANSITIONS[current].includes(next)) {
    throw new ValidationFailedError({
      status: [`A ${INVOICE_STATUS_LABELS[current]} invoice cannot move to ${INVOICE_STATUS_LABELS[next]}`],
    });
  }
}
