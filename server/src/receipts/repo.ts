import type { Database } from "bun:sqlite";
import { UserError } from "../errors";
import type { ParsedItem, ParsedReceipt } from "../nfce/parse";

export type ReceiptSummary = {
  id: number;
  accessKey: string;
  storeName: string;
  issuedAt: string;
  itemCount: number;
  paidCents: number;
};

export type ReceiptItem = {
  line: number;
  /** Text printed on the receipt; the product may have been renamed since. */
  description: string;
  productId: number;
  productName: string;
  qty: number;
  unit: string;
  unitPriceCents: number;
  totalCents: number;
};

export type ReceiptDetail = ReceiptSummary & {
  storeAddress: string;
  totalCents: number;
  discountCents: number;
  /** Products whose only purchases are in this receipt: deleting it removes them too. */
  exclusiveProducts: number;
  items: ReceiptItem[];
};

const SUMMARY = `SELECT r.id, r.access_key AS accessKey, s.name AS storeName, r.issued_at AS issuedAt,
  r.item_count AS itemCount, r.paid_cents AS paidCents
  FROM receipts r JOIN stores s ON s.id = r.store_id`;

const aliasCode = (it: ParsedItem) => it.code || `desc:${it.description}`;

export function createReceiptRepo(db: Database) {
  const byKey = db.query(`${SUMMARY} WHERE r.access_key = ?`);
  const page = db.query(`${SUMMARY} ORDER BY r.issued_at DESC, r.id DESC LIMIT ? OFFSET ?`);
  const detail = db.query(
    `SELECT r.id, r.access_key AS accessKey, s.name AS storeName, s.address AS storeAddress, r.issued_at AS issuedAt,
       r.item_count AS itemCount, r.total_cents AS totalCents, r.discount_cents AS discountCents, r.paid_cents AS paidCents
     FROM receipts r JOIN stores s ON s.id = r.store_id WHERE r.id = ?`,
  );
  const items = db.query(
    `SELECT i.line, a.description, a.product_id AS productId, p.name AS productName, i.qty, i.unit,
       i.unit_price_cents AS unitPriceCents, i.total_cents AS totalCents
     FROM receipt_items i JOIN product_aliases a ON a.id = i.alias_id JOIN products p ON p.id = a.product_id
     WHERE i.receipt_id = ? ORDER BY i.line`,
  );
  const exclusiveProducts = db.query(
    `SELECT COUNT(DISTINCT a.product_id) AS n FROM receipt_items i JOIN product_aliases a ON a.id = i.alias_id
     WHERE i.receipt_id = ?1 AND NOT EXISTS (
       SELECT 1 FROM receipt_items x JOIN product_aliases y ON y.id = x.alias_id
       WHERE y.product_id = a.product_id AND x.receipt_id <> ?1)`,
  );
  const aliasesOf = db.query(
    `SELECT DISTINCT a.id, a.product_id AS productId
     FROM receipt_items i JOIN product_aliases a ON a.id = i.alias_id WHERE i.receipt_id = ?`,
  );
  const deleteReceipt = db.query("DELETE FROM receipts WHERE id = ?");
  const deleteUnusedAlias = db.query(
    "DELETE FROM product_aliases WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM receipt_items WHERE alias_id = ?1)",
  );
  const deleteUnusedProduct = db.query(
    "DELETE FROM products WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM product_aliases WHERE product_id = ?1)",
  );
  const upsertStore = db.query(
    `INSERT INTO stores (cnpj, name, address) VALUES (?, ?, ?)
     ON CONFLICT (cnpj) DO UPDATE SET name = excluded.name, address = excluded.address RETURNING id`,
  );
  const insertReceipt = db.query(
    `INSERT INTO receipts (access_key, store_id, issued_at, item_count, total_cents, discount_cents, paid_cents)
     VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (access_key) DO NOTHING RETURNING id`,
  );
  const findAlias = db.query("SELECT id FROM product_aliases WHERE store_id = ? AND store_code = ?");
  const insertProduct = db.query("INSERT INTO products (name, unit) VALUES (?, ?) RETURNING id");
  const insertAlias = db.query(
    "INSERT INTO product_aliases (store_id, store_code, description, product_id) VALUES (?, ?, ?, ?) RETURNING id",
  );
  const insertItem = db.query(
    `INSERT INTO receipt_items (receipt_id, line, alias_id, qty, unit, unit_price_cents, total_cents)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  const aliasFor = (storeId: number, it: ParsedItem): number => {
    const code = aliasCode(it);
    const found = findAlias.get(storeId, code) as { id: number } | null;
    if (found) return found.id;
    const product = insertProduct.get(it.description, it.unit) as { id: number };
    return (insertAlias.get(storeId, code, it.description, product.id) as { id: number }).id;
  };

  /** Returns false when the receipt was already stored (idempotent re-scan). */
  const insert = db.transaction((r: ParsedReceipt): boolean => {
    const store = upsertStore.get(r.store.cnpj, r.store.name, r.store.address) as { id: number };
    const row = insertReceipt.get(
      r.accessKey,
      store.id,
      r.issuedAt,
      r.itemCount,
      r.totalCents,
      r.discountCents,
      r.paidCents,
    ) as { id: number } | null;
    if (!row) return false;
    for (const it of r.items) {
      insertItem.run(row.id, it.line, aliasFor(store.id, it), it.qty, it.unit, it.unitPriceCents, it.totalCents);
    }
    return true;
  });

  const get = (id: number): ReceiptDetail => {
    const receipt = detail.get(id) as Omit<ReceiptDetail, "items" | "exclusiveProducts"> | null;
    if (!receipt) throw new UserError(`Nota ${id} não existe.`, 404);
    return {
      ...receipt,
      exclusiveProducts: (exclusiveProducts.get(id) as { n: number }).n,
      items: items.all(id) as ReceiptItem[],
    };
  };

  /** Items go by cascade; aliases and products that no other receipt uses go with them. */
  const remove = db.transaction((id: number) => {
    const used = aliasesOf.all(id) as { id: number; productId: number }[];
    if (deleteReceipt.run(id).changes === 0) throw new UserError(`Nota ${id} não existe.`, 404);
    for (const alias of used) deleteUnusedAlias.run(alias.id);
    for (const productId of new Set(used.map((a) => a.productId))) deleteUnusedProduct.run(productId);
  });

  return {
    get,
    remove: (id: number) => remove(id),
    findByKey: (key: string) => byKey.get(key) as ReceiptSummary | null,
    list: (limit: number, offset: number) => page.all(limit, offset) as ReceiptSummary[],
    insert: (r: ParsedReceipt) => insert(r),
  };
}
