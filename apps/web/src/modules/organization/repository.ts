import { prisma } from "@/shared/database";
import type { CreateOrganizationInput } from "./schema";
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_SYSTEM_UNITS,
} from "@/modules/accounting/default-coa";

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "org"}-${suffix}`;
}

function getCurrentFiscalPeriodDates(startMonth: number): {
  name: string;
  startDate: Date;
  endDate: Date;
} {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1; // 1-12

  const fyStartYear = currentMonth >= startMonth ? currentYear : currentYear - 1;
  const startDate = new Date(Date.UTC(fyStartYear, startMonth - 1, 1));
  const endDate = new Date(Date.UTC(fyStartYear + 1, startMonth - 1, 0));

  const shortNextYear = String((fyStartYear + 1) % 100).padStart(2, "0");
  const name =
    startMonth === 1
      ? `FY ${fyStartYear}`
      : `FY ${fyStartYear}-${shortNextYear}`;

  return { name, startDate, endDate };
}

export const organizationRepository = {
  async listForUser(userId: string) {
    return prisma.organizationMember.findMany({
      where: {
        userId,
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
            gstRegistrationType: true,
            stateName: true,
            onboardingCompleted: true,
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  },

  async findUserMembership(userId: string, orgId: string) {
    return prisma.organizationMember.findFirst({
      where: {
        userId,
        orgId,
        status: "ACTIVE",
        organization: { status: "ACTIVE" },
      },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            onboardingCompleted: true,
          },
        },
      },
    });
  },

  async createWithDefaults(userId: string, input: CreateOrganizationInput) {
    const slug = buildSlug(input.name);
    const activeIndustries =
      input.primaryIndustry === "GENERAL"
        ? (["GENERAL"] as const)
        : (["GENERAL", input.primaryIndustry] as const);
    const fiscalPeriod = getCurrentFiscalPeriodDates(input.fiscalYearStartMonth);
    const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    return prisma.$transaction(
      async (tx) => {
        // 1. Create Organization
        const org = await tx.organization.create({
          data: {
            name: input.name,
            legalName: input.legalName || input.name,
            slug,
            primaryIndustry: input.primaryIndustry,
            activeIndustries: [...activeIndustries],
            baseCurrency: "INR",
            countryCode: "IN",
            stateName: input.stateName,
            stateCode: input.stateCode,
            gstRegistrationType: input.gstRegistrationType,
            gstin: input.gstin ? input.gstin.toUpperCase() : null,
            pan: input.pan ? input.pan.toUpperCase() : null,
            fiscalYearStartMonth: input.fiscalYearStartMonth,
            onboardingCompleted: true,
          },
        });

        // 2. Create Default Branch & Default Warehouse
        const branch = await tx.branch.create({
          data: {
            orgId: org.id,
            name: input.branchName,
            code: "MAIN",
            stateName: input.stateName,
            stateCode: input.stateCode,
            address: input.branchAddress || null,
            isDefault: true,
          },
        });

        await tx.warehouse.create({
          data: {
            orgId: org.id,
            branchId: branch.id,
            name: "Main Warehouse",
            code: "MAIN",
            address: input.branchAddress || null,
            isDefault: true,
          },
        });

        // 3. Assign Creator as Organization Owner (org-wide scope)
        await tx.organizationMember.create({
          data: {
            orgId: org.id,
            userId,
            branchId: null,
            role: "OWNER",
          },
        });

        // 4. Seed Default Chart of Accounts in 2 batched round trips (parents, then children)
        const parentSeeds = DEFAULT_CHART_OF_ACCOUNTS.filter((a) => !a.parentCode);
        const childSeeds = DEFAULT_CHART_OF_ACCOUNTS.filter((a) => Boolean(a.parentCode));

        await tx.account.createMany({
          data: parentSeeds.map((acc) => ({
            orgId: org.id,
            code: acc.code,
            name: acc.name,
            type: acc.type,
            subType: acc.subType,
            isSystem: true,
            description: acc.description,
          })),
        });

        const createdParents = await tx.account.findMany({
          where: {
            orgId: org.id,
            code: { in: parentSeeds.map((a) => a.code) },
          },
          select: { id: true, code: true },
        });
        const codeToId = new Map(createdParents.map((p) => [p.code, p.id]));

        if (childSeeds.length > 0) {
          await tx.account.createMany({
            data: childSeeds.map((acc) => ({
              orgId: org.id,
              code: acc.code,
              name: acc.name,
              type: acc.type,
              subType: acc.subType,
              parentAccountId: acc.parentCode ? codeToId.get(acc.parentCode) ?? null : null,
              isSystem: true,
              description: acc.description,
            })),
          });
        }

        // 5. Create Initial Open Accounting Period
        await tx.accountingPeriod.create({
          data: {
            orgId: org.id,
            name: fiscalPeriod.name,
            startDate: fiscalPeriod.startDate,
            endDate: fiscalPeriod.endDate,
            status: "OPEN",
          },
        });

        // 6. Initialize Subscription Entitlements
        await tx.organizationSubscription.create({
          data: {
            orgId: org.id,
            planCode: "STARTER",
            status: "TRIAL",
            maxBranches: 1,
            maxUsers: 2,
            enabledIndustries: [...activeIndustries],
            trialEndsAt,
          },
        });

        // 7. Seed Global System Units once if empty
        const existingSystemUnits = await tx.unit.count({
          where: { orgId: null, isSystem: true },
        });
        if (existingSystemUnits === 0) {
          await tx.unit.createMany({
            data: DEFAULT_SYSTEM_UNITS.map((unit) => ({
              orgId: null,
              name: unit.name,
              abbreviation: unit.abbreviation,
              category: unit.category,
              precision: unit.precision,
              isSystem: true,
            })),
          });
        }

        // 8. Audit Trail Entry
        await tx.auditLog.create({
          data: {
            orgId: org.id,
            userId,
            entityType: "Organization",
            entityId: org.id,
            action: "CREATE",
            after: {
              name: org.name,
              primaryIndustry: org.primaryIndustry,
              gstRegistrationType: org.gstRegistrationType,
              branchName: branch.name,
              seededAccounts: DEFAULT_CHART_OF_ACCOUNTS.length,
            },
          },
        });

        return { organization: org, defaultBranch: branch };
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },
};
