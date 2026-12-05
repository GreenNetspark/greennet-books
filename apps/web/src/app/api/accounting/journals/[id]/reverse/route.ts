import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { AccountingError, accountingService } from "@/modules/accounting/service";

const uuidSchema = z.string().uuid("Invalid journal ID");
const reverseBodySchema = z.object({
  reason: z.string().max(300).optional(),
});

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
        { data: null, error: { message: "Invalid journal ID." } },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsedBody = reverseBodySchema.safeParse(body);
    const reason = parsedBody.success ? parsedBody.data.reason : undefined;

    const reversal = await accountingService.reverseJournal(tenant, validId.data, reason);
    return NextResponse.json({ data: reversal, error: null }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError || err instanceof AccountingError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    console.error("Failed to reverse journal:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to reverse journal." } },
      { status: 500 }
    );
  }
}
