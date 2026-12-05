import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { transferStockSchema } from "@/modules/inventory/schema";
import { InventoryError, inventoryService } from "@/modules/inventory/service";

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = transferStockSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid transfer details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const result = await inventoryService.transferStock(tenant, parsed.data);
    return NextResponse.json({ data: result, error: null }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError || err instanceof InventoryError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    console.error("Failed to transfer stock:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to transfer stock." } },
      { status: 500 }
    );
  }
}
