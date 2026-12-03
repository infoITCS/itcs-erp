import { z } from "zod";

function text(max: number) {
  return z.string().trim().max(max);
}

export const documentTemplateSchema = z.object({
  companyName: text(200),
  tagline: text(200),
  logoUrl: z.string().trim().max(850_000).optional(),
  addressLine1: text(300),
  addressLine2: text(300),
  cityPostal: text(120),
  email: text(200),
  phone: text(160),
  fax: text(160),
  website: text(300),
  ntn: text(60),
  strn: text(60),
  taxpayerLabel: text(80),
  bankName: text(160),
  swiftCode: text(60),
  accountNumber: text(80),
  ibanNumber: text(80),
  accountTitle: text(200),
  branch: text(300),
  defaultNotes: text(1_000),
  footerDisclaimer: text(1_000),
  currencySymbol: text(12),
  fontFamily: z.string().trim().max(200).optional(),
});

export type DocumentTemplateInput = z.infer<typeof documentTemplateSchema>;
