import { Prisma, type GstRegistrationType, type PartyRoleType, type PartyType, type RecordStatus } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";

export interface ContactListFilters {
  role?: PartyRoleType;
  query?: string;
  status?: "ACTIVE" | "INACTIVE";
  type?: PartyType;
  hasBalance?: boolean;
  page: number;
  pageSize: number;
}

export interface CreatePartyRecord {
  name: string;
  type: PartyType;
  roles: PartyRoleType[];
  contactPerson: string;
  email: string | null;
  mobile: string;
  gstRegistrationType: GstRegistrationType;
  gstin: string | null;
  placeOfSupply: string;
  paymentTerms: string;
  creditLimit: number | null;
  openingBalance: number;
  billingAddress: string;
  shippingAddress: string;
  village: string | null;
  marketName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  notes: string | null;
  status: RecordStatus;
}

export const contactsRepository = {
  async list(ctx: TenantContext, filters: ContactListFilters) {
    assertTenantContext(ctx);

    const where: Prisma.PartyWhereInput = {
      orgId: ctx.orgId,
      status: filters.status ?? { in: ["ACTIVE", "INACTIVE"] },
    };

    if (filters.role) {
      where.roles = { some: { role: filters.role } };
    }

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.hasBalance) {
      where.openingBalance = { not: new Prisma.Decimal(0) };
    }

    if (filters.query && filters.query.trim().length > 0) {
      const q = filters.query.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { contactPerson: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { mobile: { contains: q } },
        { gstin: { contains: q, mode: "insensitive" } },
      ];
    }

    const orgBaseWhere: Prisma.PartyWhereInput = {
      orgId: ctx.orgId,
      status: { in: ["ACTIVE", "INACTIVE"] },
      ...(filters.role ? { roles: { some: { role: filters.role } } } : {}),
    };

    const [items, total, activeCount, totalCount, balanceAgg] = await Promise.all([
      prisma.party.findMany({
        where,
        include: { roles: { select: { role: true } } },
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.party.count({ where }),
      prisma.party.count({ where: { ...orgBaseWhere, status: "ACTIVE" } }),
      prisma.party.count({ where: orgBaseWhere }),
      prisma.party.aggregate({
        where: orgBaseWhere,
        _sum: { openingBalance: true },
      }),
    ]);

    return {
      items,
      total,
      summary: {
        totalReceivables: Number(balanceAgg._sum.openingBalance ?? 0),
        totalAdvances: 0,
        activeCount,
        totalCount,
      },
    };
  },

  async findById(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.party.findFirst({
      where: {
        id,
        orgId: ctx.orgId,
        status: { not: "ARCHIVED" },
      },
      include: { roles: { select: { role: true } } },
    });
  },

  async findDuplicate(ctx: TenantContext, name?: string, gstin?: string, excludeId?: string) {
    assertTenantContext(ctx);

    if (name && name.trim().length > 0) {
      const byName = await prisma.party.findFirst({
        where: {
          orgId: ctx.orgId,
          status: { not: "ARCHIVED" },
          name: { equals: name.trim(), mode: "insensitive" },
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true, name: true },
      });
      if (byName) {
        return {
          isDuplicate: true,
          reason: `A contact named "${byName.name}" already exists in your organization.`,
        };
      }
    }

    if (gstin && gstin.trim().length > 0) {
      const cleanGstin = gstin.trim().toUpperCase();
      const byGstin = await prisma.party.findFirst({
        where: {
          orgId: ctx.orgId,
          status: { not: "ARCHIVED" },
          gstin: cleanGstin,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true, name: true },
      });
      if (byGstin) {
        return {
          isDuplicate: true,
          reason: `A contact with GSTIN ${cleanGstin} already exists (${byGstin.name}).`,
        };
      }
    }

    return { isDuplicate: false };
  },

  async create(ctx: TenantContext, data: CreatePartyRecord) {
    assertTenantContext(ctx);

    return prisma.$transaction(async (tx) => {
      const party = await tx.party.create({
        data: {
          orgId: ctx.orgId,
          name: data.name,
          type: data.type,
          contactPerson: data.contactPerson,
          email: data.email,
          mobile: data.mobile,
          gstRegistrationType: data.gstRegistrationType,
          gstin: data.gstin,
          placeOfSupply: data.placeOfSupply,
          paymentTerms: data.paymentTerms,
          creditLimit: data.creditLimit !== null ? new Prisma.Decimal(data.creditLimit) : null,
          openingBalance: new Prisma.Decimal(data.openingBalance),
          billingAddress: data.billingAddress,
          shippingAddress: data.shippingAddress,
          village: data.village,
          marketName: data.marketName,
          bankAccountName: data.bankAccountName,
          bankAccountNumber: data.bankAccountNumber,
          bankIfsc: data.bankIfsc,
          notes: data.notes,
          status: data.status,
          createdBy: ctx.userId,
          updatedBy: ctx.userId,
          roles: {
            create: data.roles.map((role) => ({ role })),
          },
        },
        include: { roles: { select: { role: true } } },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Party",
          entityId: party.id,
          action: "CREATE",
          after: {
            name: party.name,
            roles: data.roles,
            status: party.status,
            gstin: party.gstin,
          },
        },
      });

      return party;
    });
  },

  async update(
    ctx: TenantContext,
    id: string,
    patch: Prisma.PartyUpdateInput,
    roles?: PartyRoleType[]
  ) {
    assertTenantContext(ctx);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.party.findFirst({
        where: { id, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
        include: { roles: { select: { role: true } } },
      });
      if (!existing) {
        return null;
      }

      if (roles && roles.length > 0) {
        await tx.partyRole.deleteMany({ where: { partyId: id } });
        await tx.partyRole.createMany({
          data: roles.map((role) => ({ partyId: id, role })),
        });
      }

      const updated = await tx.party.update({
        where: { id },
        data: {
          ...patch,
          updatedBy: ctx.userId,
        },
        include: { roles: { select: { role: true } } },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Party",
          entityId: id,
          action: "UPDATE",
          before: { name: existing.name, status: existing.status },
          after: { name: updated.name, status: updated.status },
        },
      });

      return updated;
    });
  },

  async archive(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.party.findFirst({
        where: { id, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      });
      if (!existing) {
        return null;
      }

      await tx.party.update({
        where: { id },
        data: { status: "ARCHIVED", updatedBy: ctx.userId },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Party",
          entityId: id,
          action: "DELETE",
          before: { name: existing.name, status: existing.status },
        },
      });

      return true;
    });
  },
};
