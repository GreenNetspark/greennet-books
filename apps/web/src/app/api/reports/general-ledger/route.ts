import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { reportQuerySchema } from "@/modules/reports/schema";
import { reportsService } from "@/modules/reports/service";

function handleError(err: unknown, fallback: string) {
  if (err instanceof AuthError) {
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

    const parsed = reportQuerySchema.safeParse({
      fromDate: searchParams.get("fromDate"),
      toDate: searchParams.get("toDate"),
      accountId: searchParams.get("accountId") ?? undefined,
      partyId: searchParams.get("partyId") ?? undefined,
      includeOpeningBalance: searchParams.get("includeOpeningBalance") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    if (!parsed.data.accountId) {
      return NextResponse.json(
        { data: null, error: { message: "accountId is required for General Ledger." } },
        { status: 400 }
      );
    }

    const result = await reportsService.getGeneralLedger(tenant, parsed.data);
    return NextResponse.json({ data: result, error: null });
  } catch (err) {
    return handleError(err, "Failed to load General Ledger.");
  }
}