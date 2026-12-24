import { describe, expect, test } from "bun:test";
import { csvCell } from "../src/products/csv";
import { buildNfceHtml, CAFE, makeKey, qrUrl } from "./fixtures/nfce-sp";
import { setup, TOKEN } from "./helpers";

const KEY1 = makeKey({ number: "000000801" });
const KEY2 = makeKey({ number: "000000802" });

const receipt = (key: string, item = CAFE, issued?: string) =>
  buildNfceHtml({
    key,
    issued,
    items: [item],
    count: "1",
    total: item.total,
    discount: "0,00",
    paid: item.total,
  });

function cafeHistory() {
  const pages = new Map([
    [KEY1, receipt(KEY1)],
    [KEY2, receipt(KEY2, { ...CAFE, qty: "2", unitPrice: "21,90", total: "43,80" }, "02/10/2026 10:00:00-03:00")],
  ]);
  return setup({ pages });
}

const exportRequest = (app: ReturnType<typeof setup>["app"], query = "", token = TOKEN) =>
  app.request(`/api/products/export.csv${query}`, { headers: { Authorization: `Bearer ${token}` } });

describe("product CSV export", () => {
  test("returns a BOM-prefixed spreadsheet with headers and escaped values", async () => {
    const { app } = setup();
    const res = await exportRequest(app);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="preco-vivo-produtos.csv"');
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe(
      "\uFEFFid,produto,unidade,compras,preco_primeiro,preco_ultimo,preco_minimo,preco_maximo,variacao_percentual,ultima_compra\r\n",
    );
  });

  test("requires the API token like every other /api route", async () => {
    const { app } = setup();
    expect((await exportRequest(app, "", "")).status).toBe(401);
  });

  test("exports the same filtered and sorted products as the list", async () => {
    const { call, app } = cafeHistory();
    await call("POST", "/api/receipts", { url: qrUrl(KEY1) });
    await call("POST", "/api/receipts", { url: qrUrl(KEY2) });

    const res = await exportRequest(app, "?q=caf%C3%A9&sort=name");
    expect(res.status).toBe(200);
    const [header, row, end] = (await res.text()).slice(1).split("\r\n");
    expect(header).toContain("variacao_percentual");
    expect(row).toBe("1,CAFE PILAO TRAD 500G,UN,2,18.90,21.90,18.90,21.90,15.87,2026-10-02T10:00:00-03:00");
    expect(end).toBe("");

    const filtered = await exportRequest(app, "?q=leite");
    expect((await filtered.text()).split("\r\n")).toEqual([
      "id,produto,unidade,compras,preco_primeiro,preco_ultimo,preco_minimo,preco_maximo,variacao_percentual,ultima_compra",
      "",
    ]);
    expect((await exportRequest(app, "?sort=drop")).status).toBe(400);
  });

  test("neutralizes spreadsheet formulas and quotes commas, quotes and newlines", async () => {
    const { call, app } = cafeHistory();
    await call("POST", "/api/receipts", { url: qrUrl(KEY1) });
    const list = await call("GET", "/api/products?sort=name");
    const id = list.body.items[0].id;
    const name = '=1+1,"café"\nlinha';
    expect((await call("PATCH", `/api/products/${id}`, { name })).status).toBe(200);

    const text = await (await exportRequest(app)).text();
    expect(text).toContain(`1,"'=1+1,""café""\nlinha"`);
  });

  test("csvCell handles formula markers only on strings and keeps numbers intact", () => {
    expect(csvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvCell("+5511999999999")).toBe("'+5511999999999");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("\t=1")).toBe("'\t=1");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell('a"b')).toBe('"a""b"');
  });

  test("refuses exports above the row cap instead of returning an unbounded query", async () => {
    const { db, app } = setup();
    const store = db.query("INSERT INTO stores (cnpj, name) VALUES ('99999999000199', 'LOJA') RETURNING id").get() as {
      id: number;
    };
    const receiptRow = db
      .query(
        `INSERT INTO receipts (access_key, store_id, issued_at, item_count, total_cents, discount_cents, paid_cents)
         VALUES ('k', ?, '2026-01-01T00:00:00-03:00', 5001, 500100, 0, 500100) RETURNING id`,
      )
      .get(store.id) as { id: number };
    const insProduct = db.query("INSERT INTO products (name, unit) VALUES (?, 'UN') RETURNING id");
    const insAlias = db.query(
      "INSERT INTO product_aliases (store_id, store_code, description, product_id) VALUES (?, ?, ?, ?) RETURNING id",
    );
    const insItem = db.query(
      `INSERT INTO receipt_items (receipt_id, line, alias_id, qty, unit, unit_price_cents, total_cents)
       VALUES (?, ?, ?, 1, 'UN', 100, 100)`,
    );
    db.transaction(() => {
      for (let i = 0; i < 5001; i++) {
        const product = insProduct.get(`PRODUTO ${i}`) as { id: number };
        const alias = insAlias.get(store.id, `C${i}`, `PRODUTO ${i}`, product.id) as { id: number };
        insItem.run(receiptRow.id, i + 1, alias.id);
      }
    })();

    expect((await exportRequest(app)).status).toBe(413);
    expect((await exportRequest(app, "?q=PRODUTO%20499")).status).toBe(200);
  });
});
