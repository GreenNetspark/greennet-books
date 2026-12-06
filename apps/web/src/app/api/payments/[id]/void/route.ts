import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError } from "@/modules/accounting/service";
import { PaymentError, paymentService } from "@/modules/payments/service";

const uuidSchema = z.string().uuid("Invalid payment ID");

export async function POST(
  _request: Request,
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

    const voided = await paymentService.voidPayment(tenant, validId.data);
    return NextResponse.json({ data: voided, error: null });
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
    console.error("Failed to void payment:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to void payment." } },
      { status: 500 }
    );
  }
}
