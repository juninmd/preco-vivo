import type { Database } from "bun:sqlite";

export type StoreComparison = {
  id: number;
  name: string;
  items: number;
  basketCents: number;
  cheapestCents: number;
  extraCents: number;
  extraRatio: number;
  bestCount: number;
};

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

export type MarketComparison = {
  productsConsidered: number;
  stores: StoreComparison[];
  split: BasketSplit;
};

type StoreRow = {
  id: number;
  name: string;
  items: number;
  basketCents: number;
  cheapestCents: number;
  bestCount: number;
};

// Latest price per store for each product and unit, matching the price-line rule
// (one quantity-weighted point per receipt, compared only within the same unit).
const LATEST = `
  WITH pts AS (
    SELECT a.product_id AS productId, i.unit AS unit, s.id AS storeId, s.name AS storeName,
      r.id AS receiptId, r.issued_at AS issuedAt,
      CAST(ROUND(SUM(i.qty * i.unit_price_cents) / SUM(i.qty)) AS INTEGER) AS price
    FROM receipt_items i
    JOIN product_aliases a ON a.id = i.alias_id
    JOIN receipts r ON r.id = i.receipt_id
    JOIN stores s ON s.id = r.store_id
    WHERE i.qty > 0
    GROUP BY a.product_id, i.unit, r.id, s.id
  ),
  latest AS (
    SELECT productId, unit, storeId, storeName, price,
      ROW_NUMBER() OVER (PARTITION BY storeId, productId, unit ORDER BY issuedAt DESC, receiptId DESC) AS rn
    FROM pts
  )`;

const COMPARABLE = `${LATEST},
  mins AS (
    SELECT productId, unit, MIN(price) AS minPrice
    FROM latest WHERE rn = 1
    GROUP BY productId, unit
    HAVING COUNT(*) >= 2
  )
  SELECT l.storeId AS id, l.storeName AS name, COUNT(*) AS items,
    SUM(l.price) AS basketCents, SUM(m.minPrice) AS cheapestCents,
    SUM(CASE WHEN l.price = m.minPrice THEN 1 ELSE 0 END) AS bestCount
  FROM latest l
  JOIN mins m ON m.productId = l.productId AND m.unit = l.unit
  WHERE l.rn = 1
  GROUP BY l.storeId`;

// Cheapest store for each comparable product/unit; ties break by store name then id.
const SPLIT = `${LATEST},
  mins AS (
    SELECT productId, unit, MAX(price) AS maxPrice, COUNT(*) AS storeCount
    FROM latest WHERE rn = 1
    GROUP BY productId, unit
    HAVING COUNT(*) >= 2
  ),
  cheapest AS (
    SELECT l.productId, l.unit, l.storeId, l.storeName, l.price, m.maxPrice, m.storeCount,
      ROW_NUMBER() OVER (
        PARTITION BY l.productId, l.unit
        ORDER BY l.price ASC, l.storeName COLLATE NOCASE ASC, l.storeId ASC
      ) AS rn
    FROM latest l
    JOIN mins m ON m.productId = l.productId AND m.unit = l.unit
    WHERE l.rn = 1
  )
  SELECT c.productId, p.name, c.unit, c.storeId, c.storeName,
    c.price AS priceCents, c.maxPrice AS highCents, c.storeCount
  FROM cheapest c JOIN products p ON p.id = c.productId
  WHERE c.rn = 1
  ORDER BY (c.maxPrice - c.price) * 1.0 / CASE WHEN c.maxPrice > 0 THEN c.maxPrice ELSE 1 END DESC,
    c.maxPrice - c.price DESC, p.name COLLATE NOCASE ASC, c.unit ASC`;

export function createMarketRepo(db: Database) {
  const considered = db.query(`${LATEST}
    SELECT COUNT(*) AS n FROM (
      SELECT productId, unit FROM latest WHERE rn = 1
      GROUP BY productId, unit HAVING COUNT(*) >= 2
    )`);
  const stores = db.query(`${COMPARABLE}
    ORDER BY CASE WHEN SUM(m.minPrice) > 0
      THEN (SUM(l.price) - SUM(m.minPrice)) * 1.0 / SUM(m.minPrice) ELSE 0 END ASC,
      SUM(l.price) - SUM(m.minPrice) ASC, l.storeName COLLATE NOCASE ASC`);
  const split = db.query(SPLIT);

  return {
    compare(): MarketComparison {
      const rows = stores.all() as StoreRow[];
      const productsConsidered = (considered.get() as { n: number }).n;
      const items = split.all() as SplitItem[];
      const totalCents = items.reduce((sum, item) => sum + item.priceCents, 0);
      const fullRows = rows.filter((r) => r.items === productsConsidered);
      const bestFull = fullRows.reduce<StoreRow | null>(
        (best, r) =>
          !best || r.basketCents < best.basketCents || (r.basketCents === best.basketCents && r.name < best.name)
            ? r
            : best,
        null,
      );
      const bestSingleCents = bestFull?.basketCents ?? null;
      return {
        productsConsidered,
        stores: rows.map((r) => {
          const extraCents = r.basketCents - r.cheapestCents;
          return {
            id: r.id,
            name: r.name,
            items: r.items,
            basketCents: r.basketCents,
            cheapestCents: r.cheapestCents,
            extraCents,
            extraRatio: r.cheapestCents > 0 ? extraCents / r.cheapestCents : 0,
            bestCount: r.bestCount,
          };
        }),
        split: {
          items,
          totalCents,
          bestSingleCents,
          bestSingleStore: bestFull?.name ?? null,
          savingsCents: bestSingleCents === null ? null : bestSingleCents - totalCents,
        },
      };
    },
  };
}
