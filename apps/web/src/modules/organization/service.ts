import { AuthError } from "@/shared/auth/session";
import { organizationRepository } from "./repository";
import type { CreateOrganizationInput } from "./schema";

export const organizationService = {
  async listUserOrganizations(userId: string) {
    const memberships = await organizationRepository.listForUser(userId);
    return memberships.map((m) => ({
      orgId: m.organization.id,
      name: m.organization.name,
      slug: m.organization.slug,
      primaryIndustry: m.organization.primaryIndustry,
      gstin: m.organization.gstin,
      gstRegistrationType: m.organization.gstRegistrationType,
      stateName: m.organization.stateName,
      role: m.role,
      branchName: m.branch?.name ?? "All Branches",
      onboardingCompleted: m.organization.onboardingCompleted,
    }));
  },

  async createOrganization(userId: string, input: CreateOrganizationInput) {
    return organizationRepository.createWithDefaults(userId, input);
  },

  async verifyMembership(userId: string, orgId: string) {
    const membership = await organizationRepository.findUserMembership(userId, orgId);
    if (!membership) {
      throw new AuthError("You do not have access to this organization.", 403);
    }
    return membership;
  },
};
