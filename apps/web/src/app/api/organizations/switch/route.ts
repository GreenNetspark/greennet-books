import { NextResponse } from "next/server";
import {
  ACTIVE_ORG_COOKIE,
  AuthError,
  requireAuthSession,
} from "@/shared/auth/session";
import { switchOrganizationSchema } from "@/modules/organization/schema";
import { organizationService } from "@/modules/organization/service";

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession();
    const body = await request.json().catch(() => null);
    const parsed = switchOrganizationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: { message: "Invalid organization ID." } },
        { status: 400 }
      );
    }

    const membership = await organizationService.verifyMembership(
      session.userId,
      parsed.data.orgId
    );

    const response = NextResponse.json({
      data: {
        orgId: membership.organization.id,
        name: membership.organization.name,
        role: membership.role,
      },
      error: null,
    });

    response.cookies.set(ACTIVE_ORG_COOKIE, membership.organization.id, {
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
    return NextResponse.json(
      { data: null, error: { message: "Failed to switch organization." } },
      { status: 500 }
    );
  }
}
