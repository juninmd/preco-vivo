import { Hono } from "hono";
import { UserError } from "../errors";
import { idParam, jsonBody, page } from "../http/params";
import type { createReceiptService } from "./service";

export function receiptRoutes(service: ReturnType<typeof createReceiptService>) {
  return new Hono()
    .get("/", (c) => {
      const { limit, offset } = page(c);
      return c.json({ items: service.list(limit, offset) });
    })
    .get("/:id", (c) => c.json(service.get(idParam(c))))
    .delete("/:id", (c) => {
      service.remove(idParam(c));
      return c.body(null, 204);
    })
    .post("/", async (c) => {
      const { url } = await jsonBody(c);
      if (typeof url !== "string") throw new UserError("Campo url obrigatório.");
      const result = await service.importFromInput(url);
      return c.json(result, result.created ? 201 : 200);
    });
}
