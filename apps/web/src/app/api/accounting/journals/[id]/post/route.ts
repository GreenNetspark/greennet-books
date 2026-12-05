import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError, accountingService } from "@/modules/accounting/service";

const uuidSchema = z.string().uuid("Invalid journal ID");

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
        { data: null, error: { message: "Invalid journal ID." } },
        { status: 400 }
      );
    }

    const posted = await accountingService.postDraftJournal(tenant, validId.data);
    return NextResponse.json({ data: posted, error: null });
  } catch (err) {
    if (err instanceof AuthError || err instanceof AccountingError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    console.error("Failed to post draft journal:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to post draft journal." } },
      { status: 500 }
    );
  }
}
