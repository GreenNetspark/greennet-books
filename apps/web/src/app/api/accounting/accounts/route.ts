import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import {
  createAccountSchema,
  listAccountsQuerySchema,
} from "@/modules/accounting/schema";
import { AccountingError, accountingService } from "@/modules/accounting/service";

function handleError(err: unknown, fallback: string) {
  if (err instanceof AuthError || err instanceof AccountingError) {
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

    const parsed = listAccountsQuerySchema.safeParse({
      type: searchParams.get("type") ?? undefined,
      query: searchParams.get("query") ?? undefined,
      status: searchParams.get("status") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const accounts = await accountingService.listAccounts(tenant, parsed.data);
    return NextResponse.json({
      data: accounts,
      meta: { total: accounts.length },
      error: null,
    });
  } catch (err) {
    return handleError(err, "Failed to load Chart of Accounts.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createAccountSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid account data.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await accountingService.createAccount(tenant, parsed.data);
    return NextResponse.json({ data: created, error: null }, { status: 201 });
  } catch (err) {
    return handleError(err, "Failed to create account.");
  }
}
