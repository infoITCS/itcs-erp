import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listCreditMemos } from "@/features/credit-memos/api.ts";
import { listInvoices } from "@/features/invoices/api.ts";
import { listPayments } from "@/features/payments/api.ts";
import { listQuotes } from "@/features/quotes/api.ts";
import { listSalesOrders } from "@/features/sales-orders/api.ts";
import { listSalesReceipts } from "@/features/sales-receipts/api.ts";
import { StatusPill, formatDate, formatMoney } from "@/features/sales/shared.tsx";
import { useHasPermission } from "@/hooks/useSession.ts";

export default function SalesDashboardPage() {
  const canReadQuotes = useHasPermission("quotes:read");
  const canReadOrders = useHasPermission("sales-orders:read");
  const canReadInvoices = useHasPermission("invoices:read");
  const canReadPayments = useHasPermission("payments:read");
  const canReadReceipts = useHasPermission("sales-receipts:read");
  const canReadCreditMemos = useHasPermission("credit-memos:read");
  const canReadProjects = useHasPermission("projects:read");
  const canReadProducts = useHasPermission("products:read");

  const canCreateQuote = useHasPermission("quotes:create");
  const canCreateOrder = useHasPermission("sales-orders:create");
  const canCreatePayment = useHasPermission("payments:create");
  const canCreateReceipt = useHasPermission("sales-receipts:create");
  const canCreateCreditMemo = useHasPermission("credit-memos:create");

  const quotes = useQuery({
    queryKey: ["quotes", "list", { recent: true }],
    queryFn: () => listQuotes({ limit: 5 }),
    enabled: canReadQuotes,
  });
  const orders = useQuery({
    queryKey: ["sales-orders", "list", { recent: true }],
    queryFn: () => listSalesOrders({ limit: 5 }),
    enabled: canReadOrders,
  });
  const invoices = useQuery({
    queryKey: ["invoices", "list", { recent: true }],
    queryFn: () => listInvoices({ limit: 5 }),
    enabled: canReadInvoices,
  });
  const payments = useQuery({
    queryKey: ["payments", "list", { recent: true }],
    queryFn: () => listPayments({ limit: 5 }),
    enabled: canReadPayments,
  });
  const receipts = useQuery({
    queryKey: ["sales-receipts", "list", { recent: true }],
    queryFn: () => listSalesReceipts({ limit: 5 }),
    enabled: canReadReceipts,
  });
  const creditMemos = useQuery({
    queryKey: ["credit-memos", "list", { recent: true }],
    queryFn: () => listCreditMemos({ limit: 5 }),
    enabled: canReadCreditMemos,
  });

  const quoteRows = quotes.data?.items ?? [];
  const orderRows = orders.data?.items ?? [];
  const invoiceRows = invoices.data?.items ?? [];
  const paymentRows = payments.data?.items ?? [];
  const receiptRows = receipts.data?.items ?? [];
  const creditMemoRows = creditMemos.data?.items ?? [];

  const outstanding = invoiceRows.reduce((sum, invoice) => sum + Number(invoice.total) - Number(invoice.amountPaid), 0);
  const received = paymentRows.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const directSales = receiptRows
    .filter((rec) => rec.status === "POSTED")
    .reduce((sum, rec) => sum + Number(rec.total), 0);
  const openCredit = creditMemoRows
    .filter((cm) => cm.status === "POSTED")
    .reduce((sum, cm) => sum + Math.max(0, Number(cm.total) - Number(cm.appliedAmount)), 0);

  const currency =
    paymentRows[0]?.currencyCode ??
    invoiceRows[0]?.currencyCode ??
    receiptRows[0]?.currencyCode ??
    orderRows[0]?.currencyCode ??
    quoteRows[0]?.currencyCode ??
    "PKR";

  const moduleDirectory = [
    canReadOrders && {
      title: "Sales Orders",
      description: "Confirmed customer orders, fulfillment, and invoice conversion",
      to: "/sales-orders",
      tag: "Fulfillment",
    },
    canReadProjects && {
      title: "Projects",
      description: "Track project budgets, deliverables, and sales-linked execution",
      to: "/projects",
      tag: "Delivery",
    },
    canReadProducts && {
      title: "Products & Services",
      description: "Manage physical SKUs, service offerings, pricing, and tax codes",
      to: "/products",
      tag: "Catalog",
    },
    canReadPayments && {
      title: "Customer Payments",
      description: "Record and allocate customer payments against open invoices",
      to: "/payments",
      tag: "Collections",
    },
    canReadReceipts && {
      title: "Sales Receipts",
      description: "Direct cash, card, and bank transfer sales with instant GL posting",
      to: "/sales-receipts",
      tag: "Direct Sale",
    },
    canReadCreditMemos && {
      title: "Credit Memos",
      description: "Issue customer credit notes, restock returns, and apply to invoices",
      to: "/credit-memos",
      tag: "Returns & Credit",
    },
  ].filter(Boolean) as Array<{ title: string; description: string; to: string; tag: string }>;

  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <header className="flex flex-col items-start justify-between gap-5 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-brand-800">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand-600" />
            Sales / Enterprise Hub
          </p>
          <h1 className="text-3xl font-semibold text-slate-950">Sales workspace</h1>
          <p className="mt-1 text-sm text-slate-600">
            End-to-end commercial operations: quotes, sales orders, projects, invoices, customer payments, sales receipts, and credit memos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreateQuote ? (
            <Link className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3.5 text-sm text-slate-700 transition hover:bg-slate-50" to="/quotes/new">
              New quote
            </Link>
          ) : null}
          {canCreateReceipt ? (
            <Link className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3.5 text-sm text-slate-700 transition hover:bg-slate-50" to="/sales-receipts/new">
              New sales receipt
            </Link>
          ) : null}
          {canCreateCreditMemo ? (
            <Link className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3.5 text-sm text-slate-700 transition hover:bg-slate-50" to="/credit-memos/new">
              New credit memo
            </Link>
          ) : null}
          {canCreatePayment ? (
            <Link className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3.5 text-sm text-slate-700 transition hover:bg-slate-50" to="/payments/new">
              Customer payment
            </Link>
          ) : null}
          {canCreateOrder ? (
            <Link className="inline-flex h-10 items-center rounded-md bg-brand-800 px-4 text-sm font-medium text-white transition hover:bg-brand-900" to="/sales-orders/new">
              New sales order
            </Link>
          ) : null}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {canReadQuotes ? (
          <SummaryCard label="Recent quotes" value={String(quoteRows.length)} href="/quotes" note="Active pipeline" />
        ) : null}
        {canReadOrders ? (
          <SummaryCard label="Sales orders" value={String(orderRows.length)} href="/sales-orders" note="Recent orders" />
        ) : null}
        {canReadInvoices ? (
          <SummaryCard
            label="Open receivables"
            value={formatMoney(outstanding, currency)}
            href="/invoices"
            note="Recent invoice balance"
          />
        ) : null}
        {canReadPayments ? (
          <SummaryCard
            label="Customer payments"
            value={formatMoney(received, currency)}
            href="/payments"
            note="Recent collections"
          />
        ) : null}
        {canReadReceipts ? (
          <SummaryCard
            label="Sales receipts"
            value={formatMoney(directSales, currency)}
            href="/sales-receipts"
            note="Posted direct sales"
          />
        ) : null}
        {canReadCreditMemos ? (
          <SummaryCard
            label="Open credit memos"
            value={formatMoney(openCredit, currency)}
            href="/credit-memos"
            note="Unapplied credit"
          />
        ) : null}
      </div>

      {moduleDirectory.length > 0 ? (
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Sales Operations Suite</h2>
            <span className="text-xs text-slate-500">Quick navigation across commercial &amp; billing workflows</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {moduleDirectory.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="group rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 transition hover:border-brand-300 hover:bg-white hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 group-hover:text-brand-800">{item.title}</span>
                  <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {item.tag}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{item.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {canReadOrders ? (
          <RecentPanel
            title="Sales orders"
            href="/sales-orders"
            loading={orders.isPending}
            empty="No sales orders yet."
            rows={orderRows.map((order) => ({
              id: order.id,
              href: `/sales-orders/${order.id}`,
              number: order.salesOrderNumber,
              name: order.customer?.displayName ?? "—",
              status: order.status,
              date: order.orderDate,
              total: formatMoney(order.total, order.currencyCode),
            }))}
          />
        ) : null}
        {canReadInvoices ? (
          <RecentPanel
            title="Invoices"
            href="/invoices"
            loading={invoices.isPending}
            empty="No invoices yet."
            rows={invoiceRows.map((invoice) => ({
              id: invoice.id,
              href: `/invoices/${invoice.id}`,
              number: invoice.invoiceNumber,
              name: invoice.customer?.displayName ?? "—",
              status: invoice.status,
              date: invoice.issueDate,
              total: formatMoney(invoice.total, invoice.currencyCode),
            }))}
          />
        ) : null}
        {canReadPayments ? (
          <RecentPanel
            title="Customer payments"
            href="/payments"
            loading={payments.isPending}
            empty="No customer payments recorded yet."
            rows={paymentRows.map((payment) => ({
              id: payment.id,
              href: `/payments/${payment.id}`,
              number: payment.paymentNumber,
              name: payment.customer?.displayName ?? "—",
              status: "RECEIVED",
              date: payment.receivedDate,
              total: formatMoney(payment.amount, payment.currencyCode),
            }))}
          />
        ) : null}
        {canReadReceipts ? (
          <RecentPanel
            title="Sales receipts"
            href="/sales-receipts"
            loading={receipts.isPending}
            empty="No sales receipts yet."
            rows={receiptRows.map((rec) => ({
              id: rec.id,
              href: `/sales-receipts/${rec.id}`,
              number: rec.receiptNumber,
              name: rec.customer?.displayName ?? "—",
              status: rec.status,
              date: rec.receiptDate,
              total: formatMoney(rec.total, rec.currencyCode),
            }))}
          />
        ) : null}
        {canReadCreditMemos ? (
          <RecentPanel
            title="Credit memos"
            href="/credit-memos"
            loading={creditMemos.isPending}
            empty="No credit memos yet."
            rows={creditMemoRows.map((cm) => ({
              id: cm.id,
              href: `/credit-memos/${cm.id}`,
              number: cm.creditMemoNumber,
              name: cm.customer?.displayName ?? "—",
              status: cm.status,
              date: cm.creditDate,
              total: formatMoney(cm.total, cm.currencyCode),
            }))}
          />
        ) : null}
        {canReadQuotes ? (
          <RecentPanel
            title="Quotes"
            href="/quotes"
            loading={quotes.isPending}
            empty="No quotes yet."
            rows={quoteRows.map((quote) => ({
              id: quote.id,
              href: `/quotes/${quote.id}`,
              number: quote.quoteNumber,
              name: quote.customer?.displayName ?? "—",
              status: quote.status,
              date: quote.issueDate,
              total: formatMoney(quote.total, quote.currencyCode),
            }))}
          />
        ) : null}
      </div>
    </section>
  );
}

function SummaryCard({ label, value, href, note }: { label: string; value: string; href: string; note: string }) {
  return (
    <Link
      to={href}
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow"
    >
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums text-slate-950" title={value}>
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{note}</p>
    </Link>
  );
}

function RecentPanel({
  title,
  href,
  loading,
  empty,
  rows,
}: {
  title: string;
  href: string;
  loading: boolean;
  empty: string;
  rows: Array<{ id: string; href: string; number: string; name: string; status: string; date: string; total: string }>;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <Link className="text-xs font-medium text-brand-800 hover:underline" to={href}>
          View all
        </Link>
      </div>
      <div className="p-4">
        {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}
        {!loading && rows.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : null}
        <ul className="flex flex-col divide-y divide-slate-100">
          {rows.map((row) => (
            <li key={row.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <Link className="font-mono text-xs text-slate-500 hover:underline" to={row.href}>
                  {row.number}
                </Link>
                <StatusPill status={row.status} />
              </div>
              <p className="mt-1 truncate text-sm font-medium text-slate-800">{row.name}</p>
              <div className="mt-0.5 flex items-center justify-between text-xs text-slate-500">
                <span>{formatDate(row.date)}</span>
                <span className="tabular-nums text-slate-700">{row.total}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
