import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import {
  listMovementsQuerySchema,
  recordStockMovementSchema,
} from "@/modules/inventory/schema";
import { InventoryError, inventoryService } from "@/modules/inventory/service";

function handleError(err: unknown, fallback: string) {
  if (err instanceof AuthError || err instanceof InventoryError) {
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

    const parsed = listMovementsQuerySchema.safeParse({
      warehouseId: searchParams.get("warehouseId") ?? undefined,
      productId: searchParams.get("productId") ?? undefined,
      movementType: searchParams.get("movementType") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const result = await inventoryService.listMovements(tenant, parsed.data);
    return NextResponse.json({
      data: result.data,
      total: result.total,
      meta: result.meta,
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to load stock movements.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = recordStockMovementSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid stock movement payload.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await inventoryService.recordMovement(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to record stock movement.");
  }
}
