import type { Database } from "bun:sqlite";
import { type Context, Hono } from "hono";
import { UserError } from "../errors";
import { idParam, jsonBody, page } from "../http/params";
import { MAX_EXPORT_ROWS, productsCsv } from "./csv";
import { createProductRepo, type ProductSort } from "./repo";

const SORTS: ProductSort[] = ["recent", "variation", "name", "deals"];

const readSort = (c: Context): ProductSort => {
  const sort = (c.req.query("sort") ?? "recent") as ProductSort;
  if (!SORTS.includes(sort)) throw new UserError(`sort deve ser ${SORTS.join("|")}.`);
  return sort;
};
const readQuery = (c: Context) => c.req.query("q")?.trim().slice(0, 100) || undefined;

export function productRoutes(db: Database) {
  const repo = createProductRepo(db);
  return new Hono()
    .get("/", (c) => {
      const { limit, offset } = page(c);
      return c.json({ items: repo.list(readQuery(c), readSort(c), limit, offset) });
    })
    .get("/export.csv", (c) => {
      const rows = repo.list(readQuery(c), readSort(c), MAX_EXPORT_ROWS + 1, 0);
      if (rows.length > MAX_EXPORT_ROWS) {
        throw new UserError(`Exportação limitada a ${MAX_EXPORT_ROWS} produtos; use o filtro q para reduzir.`, 413);
      }
      return c.body(productsCsv(rows), 200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="preco-vivo-produtos.csv"',
        "X-Content-Type-Options": "nosniff",
      });
    })
    .get("/:id", (c) => c.json(repo.detail(idParam(c))))
    .patch("/:id", async (c) => {
      const { name } = await jsonBody(c);
      if (typeof name !== "string" || !name.trim() || name.length > 120)
        throw new UserError("Nome deve ter 1..120 caracteres.");
      const id = idParam(c);
      repo.rename(id, name.trim());
      return c.json(repo.detail(id));
    })
    .post("/:id/merge", async (c) => {
      const { sourceIds } = await jsonBody(c);
      if (
        !Array.isArray(sourceIds) ||
        sourceIds.length === 0 ||
        sourceIds.length > 50 ||
        !sourceIds.every(Number.isSafeInteger)
      ) {
        throw new UserError("sourceIds deve ser uma lista de 1..50 ids.");
      }
      const id = idParam(c);
      repo.merge(id, sourceIds as number[]);
      return c.json(repo.detail(id));
    });
}
