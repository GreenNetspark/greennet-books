export { prisma } from "./prisma";

/**
 * Mandatory tenant context passed into every service and repository call.
 * Ensures multi-tenant isolation is enforced in the data layer.
 */
export interface TenantContext {
  orgId: string;
  userId: string;
  branchId?: string | null;
}

export function assertTenantContext(ctx: Partial<TenantContext>): asserts ctx is TenantContext {
  if (!ctx.orgId || !ctx.userId) {
    throw new Error("TENANT_CONTEXT_REQUIRED: orgId and userId are mandatory.");
  }
}
