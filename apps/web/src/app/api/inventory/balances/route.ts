import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { listBalancesQuerySchema } from "@/modules/inventory/schema";
import { InventoryError, inventoryService } from "@/modules/inventory/service";

export async function GET(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const { searchParams } = new URL(request.url);
    const parsed = listBalancesQuerySchema.safeParse({
      warehouseId: searchParams.get("warehouseId") ?? undefined,
      query: searchParams.get("query") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const balances = await inventoryService.listBalances(tenant, parsed.data);
    return NextResponse.json({
      data: balances,
      meta: { total: balances.length },
      error: null,
    });
  } catch (err) {
    if (err instanceof AuthError || err instanceof InventoryError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to load stock balances." } },
      { status: 500 }
    );
  }
}
