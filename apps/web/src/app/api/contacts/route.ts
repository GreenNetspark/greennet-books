import { NextResponse } from "next/server";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import {
  createContactSchema,
  listContactsQuerySchema,
} from "@/modules/contacts/schema";
import { contactsService } from "@/modules/contacts/service";

function handleApiError(err: unknown, fallbackMessage: string) {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { data: null, error: { message: err.message } },
      { status: err.status }
    );
  }
  console.error(fallbackMessage, err);
  return NextResponse.json(
    { data: null, error: { message: fallbackMessage } },
    { status: 500 }
  );
}

export async function GET(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const { searchParams } = new URL(request.url);

    const parsed = listContactsQuerySchema.safeParse({
      role: searchParams.get("role") ?? undefined,
      query: searchParams.get("query") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      type: searchParams.get("type") ?? undefined,
      hasBalance: searchParams.get("hasBalance") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid query parameters.",
          },
        },
        { status: 400 }
      );
    }

    const result = await contactsService.list(tenant, parsed.data);
    return NextResponse.json({
      data: result.data,
      total: result.total,
      summary: result.summary,
      meta: result.meta,
      error: null,
    });
  } catch (err) {
    return handleApiError(err, "Failed to fetch contacts.");
  }
}

export async function POST(request: Request) {
  try {
    const { tenant } = await requireTenantContext();
    const body = await request.json().catch(() => null);
    const parsed = createContactSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid contact payload.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await contactsService.create(tenant, parsed.data);
    return NextResponse.json(
      {
        data: created,
        error: null,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, "Failed to create contact.");
  }
}
