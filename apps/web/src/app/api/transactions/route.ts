import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError } from "@/modules/accounting/service";
import { InventoryError } from "@/modules/inventory/service";
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
} from "@/modules/transactions/schema";
import { TransactionError, transactionService } from "@/modules/transactions/service";

function handleError(err: unknown, fallback: string) {
  if (
    err instanceof AuthError ||
    err instanceof TransactionError ||
    err instanceof InventoryError ||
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

    const parsed = listTransactionsQuerySchema.safeParse({
      type: searchParams.get("type") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      partyId: searchParams.get("partyId") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const result = await transactionService.list(tenant, parsed.data);
    return NextResponse.json({
      data: result.data,
      total: result.total,
      meta: result.meta,
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to load transactions.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createTransactionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid transaction details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await transactionService.create(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to create transaction.");
  }
}
