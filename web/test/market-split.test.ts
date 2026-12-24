import { describe, expect, test } from "bun:test";
import { readSplit } from "../src/market-split";

const item = {
  productId: 1,
  name: "CAFE PILAO TRAD 500G",
  unit: "UN",
  storeId: 2,
  storeName: "MERCADO B",
  priceCents: 1890,
  highCents: 2190,
  storeCount: 2,
};

const data = (overrides: Record<string, unknown> = {}) => ({
  productsConsidered: 1,
  stores: [],
  split: {
    items: [item],
    totalCents: 1890,
    bestSingleCents: 2190,
    bestSingleStore: "MERCADO A",
    savingsCents: 300,
    ...overrides,
  },
});

describe("readSplit", () => {
  test("accepts a valid split and a split without a single full market", () => {
    expect(readSplit(data())).toEqual({
      items: [item],
      totalCents: 1890,
      bestSingleCents: 2190,
      bestSingleStore: "MERCADO A",
      savingsCents: 300,
    });
    expect(
      readSplit(data({ items: [], totalCents: 0, bestSingleCents: null, bestSingleStore: null, savingsCents: null })),
    ).toEqual({
      items: [],
      totalCents: 0,
      bestSingleCents: null,
      bestSingleStore: null,
      savingsCents: null,
    });
  });

  test("hides the section for older responses or inconsistent totals", () => {
    expect(readSplit({ productsConsidered: 1, stores: [] })).toBeNull();
    expect(readSplit(null)).toBeNull();
    expect(readSplit(data({ totalCents: 1 }))).toBeNull();
  });

  test("rejects malformed items instead of rendering invalid money values", () => {
    expect(readSplit(data({ items: [{ ...item, priceCents: -1 }] }))).toBeNull();
    expect(readSplit(data({ items: [{ ...item, highCents: 100 }] }))).toBeNull();
    expect(readSplit(data({ items: [{ ...item, storeName: "" }] }))).toBeNull();
    expect(readSplit(data({ items: [{ ...item, storeCount: 0 }] }))).toBeNull();
    expect(readSplit(data({ items: [{ ...item, name: 42 }] }))).toBeNull();
  });
});
