import { Prisma, type AccountType, type JournalStatus, type RecordStatus } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";

export interface AccountListFilters {
  type?: AccountType;
  query?: string;
  status?: RecordStatus;
}

export interface JournalListFilters {
  status?: JournalStatus;
  sourceType?: string;
  page: number;
  pageSize: number;
}

export const accountingRepository = {
  async listAccountsWithBalances(ctx: TenantContext, filters: AccountListFilters) {
    assertTenantContext(ctx);

    const where: Prisma.AccountWhereInput = {
      orgId: ctx.orgId,
      status: filters.status ?? { in: ["ACTIVE", "INACTIVE"] },
    };

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.query && filters.query.trim().length > 0) {
      const q = filters.query.trim();
      where.OR = [
        { code: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ];
    }

    const [accounts, postedTotals] = await Promise.all([
      prisma.account.findMany({
        where,
        include: {
          parentAccount: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ code: "asc" }],
      }),
      prisma.journalLine.groupBy({
        by: ["accountId"],
        where: {
          journal: {
            orgId: ctx.orgId,
            // Both POSTED and REVERSED journals remain in the ledger so reversals net to zero.
            status: { in: ["POSTED", "REVERSED"] },
          },
        },
        _sum: {
          debit: true,
          credit: true,
        },
      }),
    ]);

    const totalsMap = new Map(
      postedTotals.map((row) => [
        row.accountId,
        {
          debit: Number(row._sum.debit ?? 0),
          credit: Number(row._sum.credit ?? 0),
        },
      ])
    );

    return accounts.map((acc) => {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // Debit-normal: ASSET & EXPENSE; Credit-normal: LIABILITY, EQUITY, INCOME
      const isDebitNormal = acc.type === "ASSET" || acc.type === "EXPENSE";
      const balance = isDebitNormal
        ? totals.debit - totals.credit
        : totals.credit - totals.debit;

      return {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        subType: acc.subType,
        parentAccount: acc.parentAccount,
        isSystem: acc.isSystem,
        description: acc.description,
        status: acc.status,
        totalDebit: totals.debit,
        totalCredit: totals.credit,
        balance,
      };
    });
  },

  async findAccountByCodeOrParent(ctx: TenantContext, code: string, parentAccountId?: string | null) {
    assertTenantContext(ctx);
    const [existingCode, parent] = await Promise.all([
      prisma.account.findFirst({
        where: { orgId: ctx.orgId, code },
        select: { id: true },
      }),
      parentAccountId
        ? prisma.account.findFirst({
            where: { id: parentAccountId, orgId: ctx.orgId },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    return { existingCode, parent };
  },

  async createAccount(
    ctx: TenantContext,
    input: {
      code: string;
      name: string;
      type: AccountType;
      subType?: string;
      parentAccountId?: string | null;
      description?: string | null;
    }
  ) {
    assertTenantContext(ctx);

    return prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          orgId: ctx.orgId,
          code: input.code,
          name: input.name,
          type: input.type,
          subType: input.subType ?? null,
          parentAccountId: input.parentAccountId ?? null,
          isSystem: false,
          description: input.description ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Account",
          entityId: account.id,
          action: "CREATE",
          after: { code: account.code, name: account.name, type: account.type },
        },
      });

      return account;
    });
  },

  async listJournals(ctx: TenantContext, filters: JournalListFilters) {
    assertTenantContext(ctx);

    const where: Prisma.JournalWhereInput = {
      orgId: ctx.orgId,
    };
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.sourceType) {
      where.sourceType = filters.sourceType;
    }

    const [items, total] = await Promise.all([
      prisma.journal.findMany({
        where,
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
              party: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.journal.count({ where }),
    ]);

    return { items, total };
  },

  async findJournalById(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.journal.findFirst({
      where: { id, orgId: ctx.orgId },
      include: {
        lines: {
          include: {
            account: { select: { id: true, code: true, name: true, type: true } },
            party: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
  },
};
