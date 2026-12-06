import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError } from "@/modules/accounting/service";
import { applyAdvanceSchema } from "@/modules/payments/schema";
import { PaymentError, paymentService } from "@/modules/payments/service";

const uuidSchema = z.string().uuid("Invalid payment ID");

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json(
        { data: null, error: { message: "Invalid payment ID." } },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = applyAdvanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid allocation details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const updated = await paymentService.applyAdvance(tenant, validId.data, parsed.data);
    return NextResponse.json({ data: updated, error: null });
  } catch (err) {
    if (
      err instanceof AuthError ||
      err instanceof PaymentError ||
      err instanceof AccountingError
    ) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    console.error("Failed to apply advance:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to apply advance." } },
      { status: 500 }
    );
  }
}
