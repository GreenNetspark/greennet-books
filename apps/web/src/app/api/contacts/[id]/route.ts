import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthError, requireTenantContext } from "@/shared/auth/session";
import { updateContactSchema } from "@/modules/contacts/schema";
import { contactsService } from "@/modules/contacts/service";

const uuidSchema = z.string().uuid("Invalid contact ID");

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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json(
        { data: null, error: { message: "Invalid contact ID." } },
        { status: 400 }
      );
    }

    const contact = await contactsService.getById(tenant, validId.data);
    if (!contact) {
      return NextResponse.json(
        { data: null, error: { message: "Contact not found." } },
        { status: 404 }
      );
    }

    return NextResponse.json({ data: contact, error: null });
  } catch (err) {
    return handleApiError(err, "Failed to fetch contact.");
  }
}

async function handleUpdate(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json(
        { data: null, error: { message: "Invalid contact ID." } },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateContactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid update payload.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const updated = await contactsService.update(tenant, validId.data, parsed.data);
    if (!updated) {
      return NextResponse.json(
        { data: null, error: { message: "Contact not found." } },
        { status: 404 }
      );
    }

    return NextResponse.json({ data: updated, error: null });
  } catch (err) {
    return handleApiError(err, "Failed to update contact.");
  }
}

export const PATCH = handleUpdate;
export const PUT = handleUpdate;

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { tenant } = await requireTenantContext();
    const { id } = await context.params;
    const validId = uuidSchema.safeParse(id);
    if (!validId.success) {
      return NextResponse.json(
        { data: null, error: { message: "Invalid contact ID." } },
        { status: 400 }
      );
    }

    const deleted = await contactsService.archive(tenant, validId.data);
    if (!deleted) {
      return NextResponse.json(
        { data: null, error: { message: "Contact not found." } },
        { status: 404 }
      );
    }

    return NextResponse.json({ data: { deleted: true }, error: null });
  } catch (err) {
    return handleApiError(err, "Failed to archive contact.");
  }
}
