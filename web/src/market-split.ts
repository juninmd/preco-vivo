export type SplitItem = {
  productId: number;
  name: string;
  unit: string;
  storeId: number;
  storeName: string;
  priceCents: number;
  highCents: number;
  storeCount: number;
};

export type BasketSplit = {
  items: SplitItem[];
  totalCents: number;
  bestSingleCents: number | null;
  bestSingleStore: string | null;
  savingsCents: number | null;
};

const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function readItem(value: unknown): SplitItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const it = value as Record<string, unknown>;
  if (
    !isInt(it.productId) ||
    !isInt(it.storeId) ||
    !isInt(it.priceCents) ||
    !isInt(it.highCents) ||
    !isInt(it.storeCount) ||
    it.priceCents < 0 ||
    it.highCents < it.priceCents ||
    it.storeCount < 1 ||
    !isText(it.name) ||
    !isText(it.unit) ||
    !isText(it.storeName)
  ) {
    return null;
  }
  return {
    productId: it.productId,
    name: it.name,
    unit: it.unit,
    storeId: it.storeId,
    storeName: it.storeName,
    priceCents: it.priceCents,
    highCents: it.highCents,
    storeCount: it.storeCount,
  };
}

/** Validates the additive split field; older servers or malformed responses hide the section. */
export function readSplit(data: unknown): BasketSplit | null {
  if (!data || typeof data !== "object") return null;
  const split = (data as { split?: unknown }).split;
  if (!split || typeof split !== "object" || Array.isArray(split)) return null;
  const s = split as Record<string, unknown>;
  if (!Array.isArray(s.items) || !isInt(s.totalCents) || s.totalCents < 0) return null;
  if (s.bestSingleCents !== null && (!isInt(s.bestSingleCents) || s.bestSingleCents < 0)) return null;
  if (s.savingsCents !== null && (!isInt(s.savingsCents) || s.savingsCents < 0)) return null;
  if (s.bestSingleStore !== null && !isText(s.bestSingleStore)) return null;
  const items: SplitItem[] = [];
  for (const raw of s.items) {
    const item = readItem(raw);
    if (!item) return null;
    items.push(item);
  }
  const sum = items.reduce((total, item) => total + item.priceCents, 0);
  if (sum !== s.totalCents) return null;
  return {
    items,
    totalCents: s.totalCents,
    bestSingleCents: s.bestSingleCents as number | null,
    bestSingleStore: s.bestSingleStore as string | null,
    savingsCents: s.savingsCents as number | null,
  };
}
