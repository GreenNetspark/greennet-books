import { cookies } from "next/headers";
import { auth } from "@/lib/auth/server";
import { prisma, type TenantContext } from "@/shared/database";
import type { IndustryCode, MemberRole } from "@prisma/client";

export const ACTIVE_ORG_COOKIE = "gb_active_org";

export class AuthError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export interface OrganizationSummary {
  orgId: string;
  name: string;
  slug: string;
  primaryIndustry: IndustryCode;
  gstin: string | null;
  role: MemberRole;
  branchId: string | null;
  onboardingCompleted: boolean;
}

export interface AuthenticatedSession {
  authUserId: string;
  userId: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  activeOrganization: OrganizationSummary | null;
  organizations: OrganizationSummary[];
}

/**
 * Resolves the signed-in Neon Auth user, ensures a matching record exists in
 * public."User", and loads their active organization membership (respecting gb_active_org cookie).
 * Returns null if no valid session exists.
 */
export async function getAuthSession(requestedOrgId?: string): Promise<AuthenticatedSession | null> {
  const { data: session } = await auth.getSession();
  const authUser = session?.user;

  if (!authUser?.email) {
    return null;
  }

  const normalizedEmail = authUser.email.trim().toLowerCase();
  const displayName = (authUser.name || normalizedEmail.split("@")[0] || "User").trim();

  const dbUser = await prisma.user.upsert({
    where: { email: normalizedEmail },
    update: { name: displayName },
    create: {
      email: normalizedEmail,
      name: displayName,
      emailVerified: authUser.emailVerified ? new Date() : null,
    },
    select: {
      id: true,
      email: true,
      name: true,
      isSuperAdmin: true,
      status: true,
    },
  });

  if (dbUser.status !== "ACTIVE") {
    throw new AuthError("Your account has been deactivated.", 403);
  }

  const memberships = await prisma.organizationMember.findMany({
    where: {
      userId: dbUser.id,
      status: "ACTIVE",
      organization: { status: "ACTIVE" },
    },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          primaryIndustry: true,
          gstin: true,
          onboardingCompleted: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const organizations: OrganizationSummary[] = memberships.map((m) => ({
    orgId: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    primaryIndustry: m.organization.primaryIndustry,
    gstin: m.organization.gstin,
    role: m.role,
    branchId: m.branchId,
    onboardingCompleted: m.organization.onboardingCompleted,
  }));

  let cookieOrgId: string | undefined;
  if (!requestedOrgId) {
    const cookieStore = await cookies();
    cookieOrgId = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;
  }

  const activeOrganization = requestedOrgId
    ? organizations.find((o) => o.orgId === requestedOrgId) ?? null
    : (cookieOrgId ? organizations.find((o) => o.orgId === cookieOrgId) : undefined) ??
      organizations[0] ??
      null;

  if (requestedOrgId && !activeOrganization) {
    throw new AuthError("You do not have access to the requested organization.", 403);
  }

  return {
    authUserId: authUser.id,
    userId: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    isSuperAdmin: dbUser.isSuperAdmin,
    activeOrganization,
    organizations,
  };
}

/**
 * Enforces an authenticated session inside Route Handlers and Server Actions.
 * Throws AuthError(401) when unauthenticated.
 */
export async function requireAuthSession(requestedOrgId?: string): Promise<AuthenticatedSession> {
  const session = await getAuthSession(requestedOrgId);
  if (!session) {
    throw new AuthError("Unauthorized: Authentication required.", 401);
  }
  return session;
}

/**
 * Enforces both authentication and an active organization membership,
 * returning a TenantContext ready for repository calls.
 */
export async function requireTenantContext(
  requestedOrgId?: string
): Promise<{ session: AuthenticatedSession; tenant: TenantContext }> {
  const session = await requireAuthSession(requestedOrgId);
  if (!session.activeOrganization) {
    throw new AuthError("ONBOARDING_REQUIRED: Please set up an organization first.", 403);
  }

  return {
    session,
    tenant: {
      orgId: session.activeOrganization.orgId,
      userId: session.userId,
      branchId: session.activeOrganization.branchId,
    },
  };
}
