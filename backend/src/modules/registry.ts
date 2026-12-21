import type { AppModule, ModuleDependencies } from "./module";
import { createAuthModule } from "./auth";
import { createUsersModule } from "./users";
import { createProfileModule } from "./profile";
import { createRolesModule } from "./roles";
import { createPermissionsModule } from "./permissions";
import { createDashboardModule } from "./dashboard";
import { createAnalyticsModule } from "./analytics";
import { createCustomersModule } from "./customers";
import { createContactsModule } from "./contacts";
import { createLeadsModule } from "./leads";
import { createProductsModules } from "./products";
import { createResellersModules } from "./resellers";
import { createOpportunitiesModule } from "./opportunities";
import { createTendersModule } from "./tenders";
import { createSalesPipelineModule } from "./sales-pipeline";
import { createQuotesModule } from "./quotes";
import { createPricingModule } from "./pricing";
import { createSalesOrdersModule } from "./sales-orders";
import { createDeliveriesModule } from "./deliveries";
import { createInvoicesModule } from "./invoices";
import { createPaymentsModule } from "./payments";
import { createSalesReceiptsModule } from "./sales-receipts";
import { createCreditMemosModule } from "./credit-memos";
import { createCurrenciesModule } from "./currencies";
import { createDocumentSequencesModule } from "./document-sequences";
import { createOrganizationsModule } from "./organizations";
import { createDocumentTemplateModule } from "./document-template";
import { createPurchasingModule } from "./purchasing";
import { createVendorQuoteModule } from "./vendor-quotes";
import { createVendorCreditMemosModule } from "./vendor-credit-memos";
import { createVendorsModule } from "./vendors";
import { createInventoryModule } from "./inventory";
import { createAccountingModule } from "./accounting";
import { createExpensesModule } from "./expenses";
import { createProjectsModule } from "./projects";
import { createTasksModule } from "./tasks";
import { createRenewalsModule } from "./renewals";
import { createReportsModule } from "./reports";
import { createNotificationsModule } from "./notifications";
import { createAuditLogsModule } from "./audit-logs";

export function createModules(deps: ModuleDependencies): AppModule[] {
  return [
    createAuthModule(deps),
    createUsersModule(deps),
    createProfileModule(deps),
    createRolesModule(deps),
    createPermissionsModule(deps),
    createDashboardModule(deps),
    createAnalyticsModule(deps),
    createCustomersModule(deps),
    createContactsModule(deps),
    createLeadsModule(deps),
    ...createProductsModules(deps),
    ...createResellersModules(deps),
    createOpportunitiesModule(deps),
    createTendersModule(deps),
    createSalesPipelineModule(deps),
    createQuotesModule(deps),
    createPricingModule(deps),
    createSalesOrdersModule(deps),
    createDeliveriesModule(deps),
    createInvoicesModule(deps),
    createPaymentsModule(deps),
    createSalesReceiptsModule(deps),
    createCreditMemosModule(deps),
    createCurrenciesModule(deps),
    createDocumentSequencesModule(deps),
    createOrganizationsModule(deps),
    createDocumentTemplateModule(deps),
    createPurchasingModule(deps),
    createVendorQuoteModule(deps),
    createVendorCreditMemosModule(deps),
    createVendorsModule(deps),
    createInventoryModule(deps),
    createAccountingModule(deps),
    createExpensesModule(deps),
    createProjectsModule(deps),
    createTasksModule(deps),
    createRenewalsModule(deps),
    createReportsModule(deps),
    createNotificationsModule(deps),
    createAuditLogsModule(deps),
  ];
}
