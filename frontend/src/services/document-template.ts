import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/lib/http.ts";
import type { ApiSuccess } from "@/types/api.ts";

export interface DocumentTemplateSettings {
  // Company Identity
  companyName: string;
  tagline: string;
  logoUrl?: string; // Custom image or fallback to vector ITCS logo

  // Contact & Address
  addressLine1: string;
  addressLine2: string;
  cityPostal: string;
  email: string;
  phone: string;
  fax: string;
  website: string;

  // Tax Identifiers
  ntn: string;
  strn: string; // Sales Tax Registration Number
  taxpayerLabel: string; // e.g. "Taxpayer ID"

  // Banking & Payment Details
  bankName: string;
  swiftCode: string;
  accountNumber: string;
  ibanNumber: string;
  accountTitle: string;
  branch: string;

  // Terms & Disclaimers
  defaultNotes: string;
  footerDisclaimer: string;
  currencySymbol: string; // "PKR", "$" or the rupee glyph
  fontFamily?: string;
}

export const DOCUMENT_FONT_OPTIONS = [
  {
    label: "Modern Sans (Inter)",
    value: "'Inter', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif",
  },
  {
    label: "Corporate Sans (Helvetica)",
    value: "'Helvetica Neue', Arial, 'Segoe UI', sans-serif",
  },
  {
    label: "Classic Serif (Georgia)",
    value: "Georgia, 'Times New Roman', Times, serif",
  },
  {
    label: "Executive Serif (Palatino)",
    value: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
  },
] as const;

export const DEFAULT_DOCUMENT_FONT = DOCUMENT_FONT_OPTIONS[0].value;

export const DEFAULT_TEMPLATE_SETTINGS: DocumentTemplateSettings = {
  companyName: "ITCS (IT Consulting and Services)",
  tagline: "Since 2010",
  addressLine1: "6/K, Block 2, P.E.C.H.S",
  addressLine2: "Near Model School",
  cityPostal: "Karachi 75400",
  email: "info@itcs.com.pk",
  phone: "+92 21 111-482-711, +92 2134554818",
  fax: "+92 2134554818",
  website: "http://www.itcs.com.pk",
  ntn: "3670038-0",
  strn: "17-00-3670-038-19",
  taxpayerLabel: "Taxpayer ID",
  bankName: "Meezan Bank",
  swiftCode: "MEZNPKKA",
  accountNumber: "0303-0100449006",
  ibanNumber: "PK24MEZN0003030100449006",
  accountTitle: "ITCS (IT Consulting & Services)",
  branch: "F-7 Branch, Jinnah Super, Islamabad, Pakistan",
  defaultNotes: "- Prices are inclusive of all taxes.",
  footerDisclaimer: "Electronic document, no signature required.",
  currencySymbol: "\u20A8",
  fontFamily: DEFAULT_DOCUMENT_FONT,
};

const QUERY_KEY = ["document-template"] as const;
const CACHE_KEY = "itcs_erp_document_template_cache";
const LEGACY_KEY = "itcs_erp_document_template_settings";

function readLocal(key: string): DocumentTemplateSettings | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<DocumentTemplateSettings>;
    return { ...DEFAULT_TEMPLATE_SETTINGS, ...parsed };
  } catch {
    return null;
  }
}

export function getCachedDocumentTemplateSettings(): DocumentTemplateSettings {
  return readLocal(CACHE_KEY) ?? readLocal(LEGACY_KEY) ?? DEFAULT_TEMPLATE_SETTINGS;
}

function writeCache(settings: DocumentTemplateSettings): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Cache is best-effort only; the server remains the source of truth.
  }
}

export async function fetchDocumentTemplateSettings(): Promise<DocumentTemplateSettings> {
  try {
    const response = await http.get<ApiSuccess<DocumentTemplateSettings | null>>(
      "/api/v1/document-template",
    );
    const stored = response.data.data;
    if (!stored) {
      return getCachedDocumentTemplateSettings();
    }
    const merged = { ...DEFAULT_TEMPLATE_SETTINGS, ...stored };
    writeCache(merged);
    return merged;
  } catch {
    return getCachedDocumentTemplateSettings();
  }
}

export async function persistDocumentTemplateSettings(
  settings: DocumentTemplateSettings,
): Promise<DocumentTemplateSettings> {
  const response = await http.put<ApiSuccess<DocumentTemplateSettings | null>>(
    "/api/v1/document-template",
    settings,
  );
  const merged = { ...DEFAULT_TEMPLATE_SETTINGS, ...(response.data.data ?? settings) };
  writeCache(merged);
  return merged;
}

export function useDocumentTemplate(): [
  DocumentTemplateSettings,
  (settings: DocumentTemplateSettings) => Promise<void>,
  () => Promise<void>,
] {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchDocumentTemplateSettings,
    initialData: getCachedDocumentTemplateSettings,
    staleTime: 60_000,
  });
  const save = useMutation({
    mutationFn: persistDocumentTemplateSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(QUERY_KEY, saved);
    },
  });
  const reset = useMutation({
    mutationFn: () => persistDocumentTemplateSettings(DEFAULT_TEMPLATE_SETTINGS),
    onSuccess: (saved) => {
      queryClient.setQueryData(QUERY_KEY, saved);
    },
  });

  const update = async (settings: DocumentTemplateSettings): Promise<void> => {
    await save.mutateAsync(settings);
  };
  const resetToDefaults = async (): Promise<void> => {
    await reset.mutateAsync();
  };

  return [query.data ?? DEFAULT_TEMPLATE_SETTINGS, update, resetToDefaults];
}
