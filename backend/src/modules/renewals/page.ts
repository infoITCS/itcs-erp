export type RenewalSort = "createdAt" | "title" | "expiryDate";

export interface RenewalCursor {
  sort: RenewalSort;
  value: string;
  id: string;
}

export function encodeRenewalCursor(cursor: RenewalCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeRenewalCursor(cursor: string): RenewalCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "sort" in parsed &&
      "value" in parsed &&
      "id" in parsed &&
      (parsed.sort === "createdAt" || parsed.sort === "title" || parsed.sort === "expiryDate") &&
      typeof parsed.value === "string" &&
      typeof parsed.id === "string"
    ) {
      return { sort: parsed.sort, value: parsed.value, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}

export function renewalCursorWhere(cursor: RenewalCursor, order: "asc" | "desc"): Record<string, unknown> {
  const field = cursor.sort;
  const value = cursor.sort === "title" ? cursor.value : new Date(cursor.value);
  const compare = order === "desc" ? "lt" : "gt";
  return {
    OR: [
      { [field]: { [compare]: value } },
      { AND: [{ [field]: value }, { id: { [compare]: cursor.id } }] },
    ],
  };
}

export function toRenewalPage<T extends { id: string; createdAt: Date; title: string; expiryDate: Date }>(
  rows: T[],
  limit: number,
  sort: RenewalSort,
) {
  const hasNextPage = rows.length > limit;
  const items = hasNextPage ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  const value =
    last === undefined
      ? null
      : sort === "createdAt"
        ? last.createdAt.toISOString()
        : sort === "expiryDate"
          ? last.expiryDate.toISOString()
          : last.title;

  return {
    items,
    pageInfo: {
      limit,
      hasNextPage,
      nextCursor: hasNextPage && last && value !== null ? encodeRenewalCursor({ sort, value, id: last.id }) : null,
    },
  };
}
