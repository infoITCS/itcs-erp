export interface PricingCursor {
  value: string;
  id: string;
}

export function encodePricingCursor(cursor: PricingCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodePricingCursor(cursor: string): PricingCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "value" in parsed &&
      "id" in parsed &&
      typeof parsed.value === "string" &&
      typeof parsed.id === "string"
    ) {
      return { value: parsed.value, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

export function pricingCursorWhere(cursor: PricingCursor, order: "asc" | "desc"): Record<string, unknown> {
  const value = new Date(cursor.value);
  const compare = order === "desc" ? "lt" : "gt";
  return {
    OR: [
      { createdAt: { [compare]: value } },
      { AND: [{ createdAt: value }, { id: { [compare]: cursor.id } }] },
    ],
  };
}

export function toPricingPage<T extends { id: string; createdAt: Date }>(rows: T[], limit: number) {
  const hasNextPage = rows.length > limit;
  const items = hasNextPage ? rows.slice(0, limit) : rows;
  const last = items.at(-1);

  return {
    items,
    pageInfo: {
      limit,
      hasNextPage,
      nextCursor: hasNextPage && last ? encodePricingCursor({ value: last.createdAt.toISOString(), id: last.id }) : null,
    },
  };
}
