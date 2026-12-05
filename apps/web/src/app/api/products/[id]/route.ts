import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { updateProductSchema } from "@/modules/products/schema";
import { ProductError, productsService } from "@/modules/products/service";

const uuidSchema = z.string().uuid("Invalid item ID");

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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json({ data: null, error: { message: "Invalid item ID." } }, { status: 400 });
    }

    const item = await productsService.getById(tenant, validId.data);
    if (!item) {
      return NextResponse.json({ data: null, error: { message: "Item not found." } }, { status: 404 });
    }

    return NextResponse.json({ data: item, error: null });
  } catch (err) {
    return handleError(err, "Failed to load item.");
  }
}

async function handleUpdate(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json({ data: null, error: { message: "Invalid item ID." } }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid update payload.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const updated = await productsService.updateProduct(tenant, validId.data, parsed.data);
    if (!updated) {
      return NextResponse.json({ data: null, error: { message: "Item not found." } }, { status: 404 });
    }

    return NextResponse.json({ data: updated, error: null });
  } catch (err) {
    return handleError(err, "Failed to update item.");
  }
}

export const PATCH = handleUpdate;
export const PUT = handleUpdate;

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json({ data: null, error: { message: "Invalid item ID." } }, { status: 400 });
    }

    const deleted = await productsService.archiveProduct(tenant, validId.data);
    if (!deleted) {
      return NextResponse.json({ data: null, error: { message: "Item not found." } }, { status: 404 });
    }

    return NextResponse.json({ data: { deleted: true }, error: null });
  } catch (err) {
    return handleError(err, "Failed to archive item.");
  }
}
