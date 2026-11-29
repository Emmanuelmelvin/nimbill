import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { track } from "@/lib/analytics";
import { requireSessionAddress } from "@/lib/auth";
import { deleteProduct, getOwnProduct, productView, updateProduct } from "@/lib/products";
import { ProductPatchBody } from "@/lib/schemas";

type Ctx = RouteContext<"/api/products/[id]">;

// One of my products, for the edit screen.
export const GET = handle(async (_req: NextRequest, ctx: Ctx) => {
  const { id } = await ctx.params;
  const address = await requireSessionAddress();
  return json({ product: productView(await getOwnProduct(id, address)) });
});

// Change some fields. Fields left out keep their value.
export const PATCH = handle(async (req: NextRequest, ctx: Ctx) => {
  const { id } = await ctx.params;
  const address = await requireSessionAddress();
  const body = ProductPatchBody.parse(await req.json());
  const product = await updateProduct(id, address, body);
  track("product_updated", address, { fields: Object.keys(body).sort().join(",") });
  return json({ product: productView(product) });
});

export const DELETE = handle(async (_req: NextRequest, ctx: Ctx) => {
  const { id } = await ctx.params;
  const address = await requireSessionAddress();
  await deleteProduct(id, address);
  track("product_deleted", address);
  return json({ ok: true });
});
