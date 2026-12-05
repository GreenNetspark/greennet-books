import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { contactsService } from "@/modules/contacts/service";

export async function GET(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const { searchParams } = new URL(request.url);
    const name = searchParams.get("name") ?? undefined;
    const gstin = searchParams.get("gstin") ?? undefined;
    const excludeId = searchParams.get("excludeId") ?? undefined;

    const result = await contactsService.checkDuplicate(tenant, name, gstin, excludeId);
    return NextResponse.json({ data: result, error: null });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to check duplicates." } },
      { status: 500 }
    );
  }
}
