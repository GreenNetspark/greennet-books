import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError } from "@/modules/accounting/service";
import { createPaymentSchema, listPaymentsQuerySchema } from "@/modules/payments/schema";
import { PaymentError, paymentService } from "@/modules/payments/service";

function handleError(err: unknown, fallback: string) {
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
  console.error(fallback, err);
  return NextResponse.json({ data: null, error: { message: fallback } }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const { searchParams } = new URL(request.url);

    const parsed = listPaymentsQuerySchema.safeParse({
      direction: searchParams.get("direction") ?? undefined,
      kind: searchParams.get("kind") ?? undefined,
      partyId: searchParams.get("partyId") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      hasUnallocated: searchParams.get("hasUnallocated") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: { message: parsed.error.issues[0]?.message || "Invalid query parameters." },
        },
        { status: 400 }
      );
    }

    const result = await paymentService.list(tenant, parsed.data);
    return NextResponse.json({
      data: result.data,
      total: result.total,
      meta: result.meta,
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to load payments.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createPaymentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid payment details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await paymentService.create(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to record payment.");
  }
}
