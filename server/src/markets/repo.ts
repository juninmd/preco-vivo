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

export type MarketComparison = {
  productsConsidered: number;
  stores: StoreComparison[];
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

  return {
    compare(): MarketComparison {
      const rows = stores.all() as StoreRow[];
      return {
        productsConsidered: (considered.get() as { n: number }).n,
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
      };
    },
  };
}
