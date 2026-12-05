import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import {
  createProductSchema,
  listProductsQuerySchema,
} from "@/modules/products/schema";
import { ProductError, productsService } from "@/modules/products/service";

function handleError(err: unknown, fallback: string) {
  if (err instanceof AuthError || err instanceof ProductError) {
    return NextResponse.json(
      { data: null, error: { message: err.message } },
      { status: err.status }
    );
  }
  console.error(fallback, err);
  return NextResponse.json({ data: null, error: { message: fallback } }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const { searchParams } = new URL(request.url);

    const parsed = listProductsQuerySchema.safeParse({
      type: searchParams.get("type") ?? undefined,
      query: searchParams.get("query") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const result = await productsService.listProducts(tenant, parsed.data);
    return NextResponse.json({
      data: result.data,
      total: result.total,
      meta: result.meta,
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to fetch items.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createProductSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid item details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await productsService.createProduct(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to create item.");
  }
}
