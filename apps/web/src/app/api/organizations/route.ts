import { NextResponse } from "next/server";
import {
  ACTIVE_ORG_COOKIE,
  AuthError,
  requireAuthSession,
} from "@/shared/auth/session";
import { createOrganizationSchema } from "@/modules/organization/schema";
import { organizationService } from "@/modules/organization/service";

export async function GET() {
  try {
    const session = await requireAuthSession();
    const organizations = await organizationService.listUserOrganizations(session.userId);
    return NextResponse.json({
      data: organizations,
      meta: { total: organizations.length, activeOrgId: session.activeOrganization?.orgId ?? null },
      error: null,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { data: null, error: { message: "Failed to load organizations." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession();
    const body = await request.json().catch(() => null);
    const parsed = createOrganizationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: parsed.error.issues[0]?.message || "Invalid organization details.",
            issues: parsed.error.issues,
          },
        },
        { status: 400 }
      );
    }

    const created = await organizationService.createOrganization(session.userId, parsed.data);

    const response = NextResponse.json(
      {
        data: {
          orgId: created.organization.id,
          name: created.organization.name,
          slug: created.organization.slug,
          primaryIndustry: created.organization.primaryIndustry,
          defaultBranchId: created.defaultBranch.id,
        },
        error: null,
      },
      { status: 201 }
    );

    response.cookies.set(ACTIVE_ORG_COOKIE, created.organization.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
    });

    return response;
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json(
        { data: null, error: { message: err.message } },
        { status: err.status }
      );
    }
    console.error("Failed to create organization:", err);
    return NextResponse.json(
      { data: null, error: { message: "Failed to create organization." } },
      { status: 500 }
    );
  }
}
