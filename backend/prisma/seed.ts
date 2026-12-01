import "dotenv/config";
import { AccountStatus, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { DOCUMENT_PREFIX, DOCUMENT_TYPES } from "../src/common/numbering/format";
import { hashPassword } from "../src/modules/auth/password";
import { syncRbacCatalog } from "../src/modules/permissions/bootstrap";
import { CUSTOMER_PAYMENT_TERMS } from "../src/modules/customers/payment-terms";

const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
const adminFirstName = process.env.ADMIN_FIRST_NAME?.trim() || "System";
const adminLastName = process.env.ADMIN_LAST_NAME?.trim() || "Admin";

if (!adminEmail || !adminPassword || adminPassword.length < 12) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) before seeding");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL before seeding");
}

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { disposeExternalPool: true }) });

const currencies = [
  { code: "PKR", name: "Pakistani Rupee", symbol: "Rs", decimalPlaces: 2 },
  { code: "USD", name: "US Dollar", symbol: "$", decimalPlaces: 2 },
  { code: "EUR", name: "Euro", symbol: "€", decimalPlaces: 2 },
  { code: "GBP", name: "British Pound", symbol: "£", decimalPlaces: 2 },
  { code: "AED", name: "UAE Dirham", symbol: "AED", decimalPlaces: 2 },
];

const rates = [
  { base: "PKR", quote: "PKR", rate: "1.00000000" },
  { base: "USD", quote: "PKR", rate: "278.50000000" },
  { base: "EUR", quote: "PKR", rate: "302.25000000" },
  { base: "GBP", quote: "PKR", rate: "358.75000000" },
  { base: "AED", quote: "PKR", rate: "75.85000000" },
];

async function main(): Promise<void> {
  for (const currency of currencies) {
    await prisma.currency.upsert({
      where: { code: currency.code },
      update: { name: currency.name, symbol: currency.symbol, decimalPlaces: currency.decimalPlaces, isActive: true },
      create: { ...currency, isActive: true },
    });
  }

  const organization = await prisma.organization.upsert({
    where: { code: "ITCS" },
    update: { name: "ITCS", status: "ACTIVE", baseCurrencyCode: "PKR" },
    create: { code: "ITCS", name: "ITCS", baseCurrencyCode: "PKR", status: "ACTIVE" },
  });

  const paymentTerms = [
    ...CUSTOMER_PAYMENT_TERMS,
    { code: "NET15", name: "Net 15", dueDays: 15, requiresPrepayment: false },
    { code: "NET30", name: "Net 30", dueDays: 30, requiresPrepayment: false },
    { code: "ADVANCE", name: "Advance payment", dueDays: 0, requiresPrepayment: true },
  ];
  for (const term of paymentTerms) {
    await prisma.paymentTerm.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: term.code } },
      update: { name: term.name, dueDays: term.dueDays, requiresPrepayment: term.requiresPrepayment, isActive: true },
      create: { organizationId: organization.id, ...term, isActive: true },
    });
  }

  await prisma.customerPricingGroup.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: "STANDARD" } },
    update: { name: "Standard", groupType: "PRICING_TIER", discountPercent: null, isActive: true },
    create: {
      organizationId: organization.id,
      code: "STANDARD",
      name: "Standard",
      groupType: "PRICING_TIER",
      isActive: true,
    },
  });

  const accountingCategories = [
    { code: "LOCAL", name: "Local" },
    { code: "REGIONAL", name: "Regional" },
    { code: "EXPORT", name: "Export" },
  ];
  for (const category of accountingCategories) {
    await prisma.accountingCategory.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: category.code } },
      update: { name: category.name, isActive: true },
      create: { organizationId: organization.id, code: category.code, name: category.name, isActive: true },
    });
  }

  await syncRbacCatalog(prisma);

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { organizationId_code: { organizationId: organization.id, code: "admin" } },
  });

  const passwordHash = await hashPassword(adminPassword);
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash,
      firstName: adminFirstName,
      lastName: adminLastName,
      status: AccountStatus.ACTIVE,
      failedLoginCount: 0,
      lockedAt: null,
      passwordChangedAt: new Date(),
    },
    create: {
      email: adminEmail,
      passwordHash,
      firstName: adminFirstName,
      lastName: adminLastName,
      status: AccountStatus.ACTIVE,
    },
  });

  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: admin.id } },
    update: { status: AccountStatus.ACTIVE },
    create: { organizationId: organization.id, userId: admin.id, status: AccountStatus.ACTIVE },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: adminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: adminRole.id },
  });

  const effectiveDate = new Date("2026-01-01T00:00:00.000Z");
  for (const rate of rates) {
    await prisma.exchangeRate.upsert({
      where: {
        organizationId_baseCurrencyCode_quoteCurrencyCode_effectiveDate: {
          organizationId: organization.id,
          baseCurrencyCode: rate.base,
          quoteCurrencyCode: rate.quote,
          effectiveDate,
        },
      },
      update: { rate: rate.rate, source: "seed", isActive: true },
      create: {
        organizationId: organization.id,
        baseCurrencyCode: rate.base,
        quoteCurrencyCode: rate.quote,
        rate: rate.rate,
        effectiveDate,
        source: "seed",
        isActive: true,
      },
    });
  }

  const year = 2026;
  for (const documentType of DOCUMENT_TYPES) {
    await prisma.documentSequence.upsert({
      where: {
        organizationId_documentType_year: {
          organizationId: organization.id,
          documentType,
          year,
        },
      },
      update: { prefix: DOCUMENT_PREFIX[documentType] },
      create: {
        organizationId: organization.id,
        documentType,
        prefix: DOCUMENT_PREFIX[documentType],
        nextNumber: 1,
        padding: 5,
        year,
      },
    });
  }

  const defaultAccounts = [
    { code: "10000", name: "Cash on Hand", accountType: "ASSET" as const, normalBalance: "DEBIT" as const, isCash: true },
    { code: "10100", name: "Bank - Operating Account", accountType: "ASSET" as const, normalBalance: "DEBIT" as const, isBank: true },
    { code: "11000", name: "Accounts Receivable", accountType: "ASSET" as const, normalBalance: "DEBIT" as const },
    { code: "15000", name: "Inventory - Products", accountType: "ASSET" as const, normalBalance: "DEBIT" as const },
    { code: "20100", name: "Accounts Payable", accountType: "LIABILITY" as const, normalBalance: "CREDIT" as const },
    { code: "21000", name: "Credit Card Payable", accountType: "LIABILITY" as const, normalBalance: "CREDIT" as const },
    { code: "30000", name: "Owner's Equity", accountType: "EQUITY" as const, normalBalance: "CREDIT" as const },
    { code: "40000", name: "Sales Revenue", accountType: "REVENUE" as const, normalBalance: "CREDIT" as const },
    { code: "40100", name: "Service Revenue", accountType: "REVENUE" as const, normalBalance: "CREDIT" as const },
    { code: "50000", name: "Cost of Goods Sold", accountType: "EXPENSE" as const, normalBalance: "DEBIT" as const },
    { code: "50100", name: "Inventory Expense", accountType: "EXPENSE" as const, normalBalance: "DEBIT" as const },
    { code: "60000", name: "Operating Expenses", accountType: "EXPENSE" as const, normalBalance: "DEBIT" as const },
  ];

  let operatingBankAccountId: string | undefined;
  for (const account of defaultAccounts) {
    const { isBank = false, isCash = false, ...fields } = account;
    const saved = await prisma.accountingAccount.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: account.code } },
      update: { name: fields.name, accountType: fields.accountType, normalBalance: fields.normalBalance, isActive: true, isSystem: true },
      create: {
        organizationId: organization.id,
        ...fields,
        currencyCode: organization.baseCurrencyCode,
        isBank,
        isCash,
        isSystem: true,
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
    if (account.code === "10100") {
      operatingBankAccountId = saved.id;
    }
  }

  if (operatingBankAccountId) {
    await prisma.bankAccount.upsert({
      where: { organizationId_accountNumber: { organizationId: organization.id, accountNumber: "•••• 0001" } },
      update: { name: "Operating Bank Account", isActive: true },
      create: {
        organizationId: organization.id,
        glAccountId: operatingBankAccountId,
        name: "Operating Bank Account",
        bankName: "Default Bank",
        accountNumber: "•••• 0001",
        currencyCode: organization.baseCurrencyCode,
        createdById: admin.id,
        updatedById: admin.id,
      },
    });
  }

  const defaultUoms = [
    { code: "EACH", name: "Each" },
    { code: "HOUR", name: "Hour" },
    { code: "DAY", name: "Day" },
    { code: "MONTH", name: "Month" },
    { code: "LICENSE", name: "License" },
    { code: "KG", name: "Kilogram" },
    { code: "BOX", name: "Box" },
  ];
  for (const uom of defaultUoms) {
    await prisma.unitOfMeasure.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: uom.code } },
      update: { name: uom.name, isActive: true },
      create: { organizationId: organization.id, code: uom.code, name: uom.name, isActive: true },
    });
  }

  const defaultTaxCodes = [
    { code: "ZERO", name: "Zero rated", rate: "0.0000" },
    { code: "STD", name: "Standard VAT", rate: "17.0000" },
    { code: "EXEMPT", name: "Exempt", rate: "0.0000" },
  ];
  for (const tax of defaultTaxCodes) {
    await prisma.taxCode.upsert({
      where: { organizationId_code: { organizationId: organization.id, code: tax.code } },
      update: { name: tax.name, rate: tax.rate, isActive: true },
      create: {
        organizationId: organization.id,
        code: tax.code,
        name: tax.name,
        rate: tax.rate,
        isActive: true,
      },
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
