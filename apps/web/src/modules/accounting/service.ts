import { Prisma, type JournalStatus } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";
import { formatScaledDecimal, toScaledBigInt, ZERO_MONEY } from "./money";
import { accountingRepository } from "./repository";
import type {
  CreateAccountInput,
  CreateJournalInput,
  ListAccountsQuery,
  ListJournalsQuery,
} from "./schema";

export class AccountingError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "AccountingError";
    this.status = status;
  }
}

function serializeJournal(journal: Awaited<ReturnType<typeof accountingRepository.findJournalById>>) {
  if (!journal) return null;
  let totalDebit = ZERO_MONEY;
  let totalCredit = ZERO_MONEY;

  const lines = journal.lines.map((line) => {
    const debitNum = Number(line.debit);
    const creditNum = Number(line.credit);
    totalDebit += toScaledBigInt(line.debit.toString());
    totalCredit += toScaledBigInt(line.credit.toString());
    return {
      id: line.id,
      accountId: line.accountId,
      accountCode: line.account.code,
      accountName: line.account.name,
      accountType: line.account.type,
      partyId: line.partyId,
      partyName: line.party?.name ?? null,
      description: line.description,
      debit: debitNum,
      credit: creditNum,
    };
  });

  return {
    id: journal.id,
    journalNumber: journal.journalNumber,
    entryDate: journal.entryDate.toISOString().slice(0, 10),
    sourceType: journal.sourceType,
    sourceId: journal.sourceId,
    memo: journal.memo,
    status: journal.status,
    reversedJournalId: journal.reversedJournalId,
    postedAt: journal.postedAt ? journal.postedAt.toISOString() : null,
    createdAt: journal.createdAt.toISOString(),
    totalDebit: Number(formatScaledDecimal(totalDebit)),
    totalCredit: Number(formatScaledDecimal(totalCredit)),
    lines,
  };
}

async function generateJournalNumber(tx: Prisma.TransactionClient, orgId: string): Promise<string> {
  const count = await tx.journal.count({ where: { orgId } });
  const seq = String(count + 1).padStart(5, "0");
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `JRN-${seq}-${suffix}`;
}

async function assertPeriodOpen(
  tx: Prisma.TransactionClient,
  orgId: string,
  entryDate: Date
): Promise<string | null> {
  const period = await tx.accountingPeriod.findFirst({
    where: {
      orgId,
      startDate: { lte: entryDate },
      endDate: { gte: entryDate },
    },
    orderBy: { startDate: "desc" },
  });

  if (period && period.status !== "OPEN") {
    throw new AccountingError(
      `Accounting period "${period.name}" is ${period.status}. Postings are blocked.`,
      409
    );
  }

  return period?.id ?? null;
}

function assertBalancedLines(lines: CreateJournalInput["lines"]) {
  if (lines.length < 2) {
    throw new AccountingError("A journal entry requires at least two lines.", 400);
  }

  let debitTotal = ZERO_MONEY;
  let creditTotal = ZERO_MONEY;

  for (const line of lines) {
    const d = toScaledBigInt(line.debit);
    const c = toScaledBigInt(line.credit);
    if (d < ZERO_MONEY || c < ZERO_MONEY) {
      throw new AccountingError("Debit and credit amounts cannot be negative.", 400);
    }
    if (d === ZERO_MONEY && c === ZERO_MONEY) {
      throw new AccountingError("Each journal line must have a positive debit or credit.", 400);
    }
    if (d > ZERO_MONEY && c > ZERO_MONEY) {
      throw new AccountingError("A journal line cannot carry both debit and credit.", 400);
    }
    debitTotal += d;
    creditTotal += c;
  }

  if (debitTotal <= ZERO_MONEY || debitTotal !== creditTotal) {
    throw new AccountingError("Unbalanced journal: total debits must equal total credits.", 400);
  }
}

export const accountingService = {
  async listAccounts(ctx: TenantContext, query: ListAccountsQuery) {
    const statusFilter =
      query.status === "all" ? undefined : query.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";
    return accountingRepository.listAccountsWithBalances(ctx, {
      type: query.type,
      query: query.query,
      status: statusFilter,
    });
  },

  async createAccount(ctx: TenantContext, input: CreateAccountInput) {
    const code = input.code.trim().toUpperCase();
    const { existingCode, parent } = await accountingRepository.findAccountByCodeOrParent(
      ctx,
      code,
      input.parentAccountId
    );

    if (existingCode) {
      throw new AccountingError(`Account code "${code}" already exists in this organization.`, 409);
    }
    if (input.parentAccountId && !parent) {
      throw new AccountingError("Parent account not found in this organization.", 404);
    }

    return accountingRepository.createAccount(ctx, {
      code,
      name: input.name.trim(),
      type: input.type,
      subType: input.subType?.trim() || undefined,
      parentAccountId: input.parentAccountId ?? null,
      description: input.description?.trim() || null,
    });
  },

  async listJournals(ctx: TenantContext, query: ListJournalsQuery) {
    const statusFilter: JournalStatus | undefined =
      query.status === "all" ? undefined : query.status;

    const result = await accountingRepository.listJournals(ctx, {
      status: statusFilter,
      sourceType: query.sourceType || undefined,
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      data: result.items.map((j) => serializeJournal(j)),
      total: result.total,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
      },
    };
  },

  /**
   * Single shared journal entry creation/posting engine for ALL modules
   * (Manual journals, Sales Invoices, Purchase Bills, Advances, FarmerOne settlements).
   */
  async createJournal(ctx: TenantContext, input: CreateJournalInput) {
    assertTenantContext(ctx);
    assertBalancedLines(input.lines);

    const parsedDate = new Date(input.entryDate);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new AccountingError("Invalid entryDate.", 400);
    }
    const entryDate = new Date(
      Date.UTC(parsedDate.getUTCFullYear(), parsedDate.getUTCMonth(), parsedDate.getUTCDate())
    );

    const normalizedKey = input.idempotencyKey?.trim() || null;

    return prisma.$transaction(
      async (tx) => {
        // 1. Idempotency check
        if (normalizedKey) {
          const existing = await tx.journal.findFirst({
            where: { orgId: ctx.orgId, idempotencyKey: normalizedKey },
            include: {
              lines: {
                include: {
                  account: { select: { id: true, code: true, name: true, type: true } },
                  party: { select: { id: true, name: true } },
                },
              },
            },
          });
          if (existing) {
            return serializeJournal(existing);
          }
        }

        // 2. Period lock check when posting
        const periodId = input.postImmediately
          ? await assertPeriodOpen(tx, ctx.orgId, entryDate)
          : null;

        // 3. Tenant ownership verification for all referenced accounts and parties
        const accountIds = [...new Set(input.lines.map((l) => l.accountId))];
        const partyIds = [
          ...new Set(input.lines.map((l) => l.partyId).filter((id): id is string => Boolean(id))),
        ];

        const [validAccounts, validParties] = await Promise.all([
          tx.account.findMany({
            where: { orgId: ctx.orgId, id: { in: accountIds }, status: "ACTIVE" },
            select: { id: true },
          }),
          partyIds.length > 0
            ? tx.party.findMany({
                where: { orgId: ctx.orgId, id: { in: partyIds } },
                select: { id: true },
              })
            : Promise.resolve([]),
        ]);

        if (validAccounts.length !== accountIds.length) {
          throw new AccountingError(
            "One or more accounts do not exist or are inactive in this organization.",
            400
          );
        }
        if (validParties.length !== partyIds.length) {
          throw new AccountingError(
            "One or more referenced contacts do not belong to this organization.",
            400
          );
        }

        // 4. Create Journal + Lines
        const journalNumber = await generateJournalNumber(tx, ctx.orgId);
        const now = new Date();
        const status: JournalStatus = input.postImmediately ? "POSTED" : "DRAFT";

        const created = await tx.journal.create({
          data: {
            orgId: ctx.orgId,
            branchId: ctx.branchId ?? null,
            periodId,
            journalNumber,
            entryDate,
            sourceType: input.sourceType,
            sourceId: input.sourceId ?? null,
            idempotencyKey: normalizedKey,
            memo: input.memo ?? null,
            status,
            createdBy: ctx.userId,
            postedBy: input.postImmediately ? ctx.userId : null,
            postedAt: input.postImmediately ? now : null,
            lines: {
              create: input.lines.map((line) => ({
                accountId: line.accountId,
                partyId: line.partyId ?? null,
                description: line.description ?? null,
                debit: new Prisma.Decimal(formatScaledDecimal(toScaledBigInt(line.debit))),
                credit: new Prisma.Decimal(formatScaledDecimal(toScaledBigInt(line.credit))),
              })),
            },
          },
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

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Journal",
            entityId: created.id,
            action: input.postImmediately ? "POST" : "CREATE",
            after: {
              journalNumber: created.journalNumber,
              status: created.status,
              sourceType: created.sourceType,
            },
          },
        });

        return serializeJournal(created);
      },
      { maxWait: 10000, timeout: 15000 }
    );
  },

  async postDraftJournal(ctx: TenantContext, journalId: string) {
    assertTenantContext(ctx);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.journal.findFirst({
        where: { id: journalId, orgId: ctx.orgId },
        include: { lines: true },
      });

      if (!existing) {
        throw new AccountingError("Journal entry not found.", 404);
      }
      if (existing.status !== "DRAFT") {
        throw new AccountingError(`Only DRAFT journals can be posted (current: ${existing.status}).`, 409);
      }

      const periodId = await assertPeriodOpen(tx, ctx.orgId, existing.entryDate);

      let debitTotal = ZERO_MONEY;
      let creditTotal = ZERO_MONEY;
      for (const line of existing.lines) {
        debitTotal += toScaledBigInt(line.debit.toString());
        creditTotal += toScaledBigInt(line.credit.toString());
      }
      if (debitTotal <= ZERO_MONEY || debitTotal !== creditTotal) {
        throw new AccountingError("Cannot post unbalanced journal.", 400);
      }

      const posted = await tx.journal.update({
        where: { id: existing.id },
        data: {
          status: "POSTED",
          periodId,
          postedBy: ctx.userId,
          postedAt: new Date(),
        },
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

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Journal",
          entityId: posted.id,
          action: "POST",
          before: { status: "DRAFT" },
          after: { status: "POSTED", journalNumber: posted.journalNumber },
        },
      });

      return serializeJournal(posted);
    });
  },

  async reverseJournal(ctx: TenantContext, journalId: string, reason?: string) {
    assertTenantContext(ctx);

    return prisma.$transaction(
      async (tx) => {
        const original = await tx.journal.findFirst({
          where: { id: journalId, orgId: ctx.orgId },
          include: { lines: true },
        });

        if (!original) {
          throw new AccountingError("Journal entry not found.", 404);
        }
        if (original.status !== "POSTED") {
          throw new AccountingError(
            `Only POSTED journals can be reversed (current: ${original.status}).`,
            409
          );
        }

        const reversalDate = new Date();
        const utcDate = new Date(
          Date.UTC(
            reversalDate.getUTCFullYear(),
            reversalDate.getUTCMonth(),
            reversalDate.getUTCDate()
          )
        );
        const periodId = await assertPeriodOpen(tx, ctx.orgId, utcDate);
        const reversalNumber = await generateJournalNumber(tx, ctx.orgId);

        const reversal = await tx.journal.create({
          data: {
            orgId: ctx.orgId,
            branchId: original.branchId,
            periodId,
            journalNumber: reversalNumber,
            entryDate: utcDate,
            sourceType: "REVERSAL",
            sourceId: original.id,
            memo: reason?.trim()
              ? `Reversal of ${original.journalNumber}: ${reason.trim()}`
              : `Reversal of ${original.journalNumber}`,
            status: "POSTED",
            reversedJournalId: original.id,
            createdBy: ctx.userId,
            postedBy: ctx.userId,
            postedAt: new Date(),
            lines: {
              create: original.lines.map((line) => ({
                accountId: line.accountId,
                partyId: line.partyId,
                description: line.description
                  ? `Reversal: ${line.description}`
                  : `Reversal of ${original.journalNumber}`,
                debit: line.credit,
                credit: line.debit,
              })),
            },
          },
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

        await tx.journal.update({
          where: { id: original.id },
          data: { status: "REVERSED" },
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Journal",
            entityId: original.id,
            action: "REVERSE",
            before: { status: "POSTED" },
            after: { status: "REVERSED", reversalJournalId: reversal.id },
          },
        });

        return serializeJournal(reversal);
      },
      { maxWait: 10000, timeout: 15000 }
    );
  },
};
