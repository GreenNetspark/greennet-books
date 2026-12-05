import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { createUnitSchema } from "@/modules/products/schema";
import { ProductError, productsService } from "@/modules/products/service";

export async function GET() {
  try {
    const { tenant } = await requireTenantContext();
    const units = await productsService.listUnits(tenant);
    return NextResponse.json({
      data: units,
      meta: { total: units.length },
      error: null,
    });
  } catch (err) {
    if (err instanceof AuthError || err instanceof ProductError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to load units." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createUnitSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid unit details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await productsService.createUnit(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError || err instanceof ProductError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to create unit." } },
      { status: 500 }
    );
  }
}
