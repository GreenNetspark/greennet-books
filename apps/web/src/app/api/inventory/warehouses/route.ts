import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { createWarehouseSchema } from "@/modules/inventory/schema";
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

export async function GET() {
  try {
    const { tenant } = await requireTenantContext();
    const warehouses = await inventoryService.listWarehouses(tenant);
    return NextResponse.json({
      data: warehouses,
      meta: { total: warehouses.length },
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to load warehouses.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createWarehouseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid warehouse details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await inventoryService.createWarehouse(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to create warehouse.");
  }
}
