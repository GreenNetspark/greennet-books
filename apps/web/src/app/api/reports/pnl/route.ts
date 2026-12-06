import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { pnlQuerySchema } from "@/modules/reports/schema";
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

    const parsed = pnlQuerySchema.safeParse({
      fromDate: searchParams.get("fromDate"),
      toDate: searchParams.get("toDate"),
      includeZeroBalances: searchParams.get("includeZeroBalances") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: parsed.error.issues[0]?.message || "Invalid query." } },
        { status: 400 }
      );
    }

    const result = await reportsService.getProfitAndLoss(tenant, parsed.data);
    return NextResponse.json({ data: result, error: null });
  } catch (err) {
    return handleError(err, "Failed to load Profit & Loss.");
  }
}