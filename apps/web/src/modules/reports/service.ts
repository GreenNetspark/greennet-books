import { Prisma, type AccountType } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";
import type {
  ReportQuery,
  TrialBalanceQuery,
  PnlQuery,
  BalanceSheetQuery,
  GstSummaryQuery,
} from "./schema";

export interface GeneralLedgerLine {
  id: string;
  date: string;
  journalNumber: string;
  accountCode: string;
  accountName: string;
  partyName: string | null;
  description: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
  sourceType: string;
}

export interface GeneralLedgerResult {
  account: {
    id: string;
    code: string;
    name: string;
    type: AccountType;
  };
  openingBalance: number;
  lines: GeneralLedgerLine[];
  closingBalance: number;
  totalDebit: number;
  totalCredit: number;
}

export interface TrialBalanceLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  debitBalance: number;
  creditBalance: number;
}

export interface TrialBalanceResult {
  lines: TrialBalanceLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

export interface PnlLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  amount: number;
}

export interface PnlResult {
  revenue: PnlLine[];
  expenses: PnlLine[];
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
}

export interface BalanceSheetLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  amount: number;
}

export interface BalanceSheetResult {
  assets: BalanceSheetLine[];
  liabilities: BalanceSheetLine[];
  equity: BalanceSheetLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  isBalanced: boolean;
}

export interface GstSummaryLine {
  gstin: string | null;
  partyName: string;
  placeOfSupply: string;
  isInterState: boolean;
  invoiceCount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

export interface GstSummaryResult {
  intraState: GstSummaryLine[];
  interState: GstSummaryLine[];
  totals: {
    invoiceCount: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
  };
}

function parseDateUTC(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function endOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

export const reportsService = {
  async getGeneralLedger(ctx: TenantContext, query: ReportQuery) {
    assertTenantContext(ctx);
    const { fromDate, toDate, accountId, includeOpeningBalance } = query;

    const from = parseDateUTC(fromDate);
    const to = endOfDay(parseDateUTC(toDate));

    // Get the account details
    const account = await prisma.account.findFirst({
      where: { id: accountId, orgId: ctx.orgId },
      select: { id: true, code: true, name: true, type: true },
    });

    if (!account) {
      throw new Error("Account not found.");
    }

    // Calculate opening balance (all POSTED/REVERSED entries before fromDate)
    let openingBalance = 0;
    if (includeOpeningBalance) {
      const openingTotals = await prisma.journalLine.groupBy({
        by: ["accountId"],
        where: {
          accountId: account.id,
          journal: {
            orgId: ctx.orgId,
            status: { in: ["POSTED", "REVERSED"] },
            entryDate: { lt: from },
          },
        },
        _sum: {
          debit: true,
          credit: true,
        },
      });

      const totals = openingTotals[0] ?? { _sum: { debit: null, credit: null } };
      const debit = Number(totals._sum.debit ?? 0);
      const credit = Number(totals._sum.credit ?? 0);

      const isDebitNormal = account.type === "ASSET" || account.type === "EXPENSE";
      openingBalance = isDebitNormal ? debit - credit : credit - debit;
    }

    // Get all journal lines for the account in the date range
    const lines = await prisma.journalLine.findMany({
      where: {
        accountId: account.id,
        journal: {
          orgId: ctx.orgId,
          status: { in: ["POSTED", "REVERSED"] },
          entryDate: { gte: from, lte: to },
        },
      },
      include: {
        journal: {
          select: {
            id: true,
            journalNumber: true,
            entryDate: true,
            sourceType: true,
            memo: true,
          },
        },
        party: {
          select: { name: true },
        },
      },
      orderBy: [{ journal: { entryDate: "asc" } }, { createdAt: "asc" }],
    });

    let runningBalance = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const isDebitNormal = account.type === "ASSET" || account.type === "EXPENSE";

    const glLines: GeneralLedgerLine[] = lines.map((line) => {
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      totalDebit += debit;
      totalCredit += credit;

      const balanceChange = isDebitNormal ? debit - credit : credit - debit;
      runningBalance += balanceChange;

      return {
        id: line.id,
        date: line.journal.entryDate.toISOString().slice(0, 10),
        journalNumber: line.journal.journalNumber,
        accountCode: account.code,
        accountName: account.name,
        partyName: line.party?.name ?? null,
        description: line.description ?? line.journal.memo,
        debit,
        credit,
        runningBalance,
        sourceType: line.journal.sourceType,
      };
    });

    const closingBalance = openingBalance + (isDebitNormal ? totalDebit - totalCredit : totalCredit - totalDebit);

    return {
      account: {
        id: account.id,
        code: account.code,
        name: account.name,
        type: account.type,
      },
      openingBalance,
      lines: glLines,
      closingBalance,
      totalDebit,
      totalCredit,
    };
  },

  async getTrialBalance(ctx: TenantContext, query: TrialBalanceQuery) {
    assertTenantContext(ctx);
    const { asOfDate, accountType } = query;

    const asOf = endOfDay(parseDateUTC(asOfDate));

    const where: Prisma.AccountWhereInput = {
      orgId: ctx.orgId,
      status: { in: ["ACTIVE", "INACTIVE"] },
    };
    if (accountType) where.type = accountType;

    const [accounts, postedTotals] = await Promise.all([
      prisma.account.findMany({
        where,
        orderBy: [{ code: "asc" }],
      }),
      prisma.journalLine.groupBy({
        by: ["accountId"],
        where: {
          journal: {
            orgId: ctx.orgId,
            status: { in: ["POSTED", "REVERSED"] },
            entryDate: { lte: asOf },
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

    const lines: TrialBalanceLine[] = [];
    let totalDebit = 0;
    let totalCredit = 0;

    for (const acc of accounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      const isDebitNormal = acc.type === "ASSET" || acc.type === "EXPENSE";
      const balance = isDebitNormal
        ? totals.debit - totals.credit
        : totals.credit - totals.debit;

      if (balance !== 0 || balance === 0) {
        // Include all accounts for trial balance
        const debitBalance = balance > 0 ? balance : 0;
        const creditBalance = balance < 0 ? -balance : 0;

        totalDebit += debitBalance;
        totalCredit += creditBalance;

        lines.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          debitBalance,
          creditBalance,
        });
      }
    }

    return {
      lines,
      totalDebit,
      totalCredit,
      isBalanced: Math.abs(totalDebit - totalCredit) < 0.0001,
    };
  },

  async getProfitAndLoss(ctx: TenantContext, query: PnlQuery) {
    assertTenantContext(ctx);
    const { fromDate, toDate, includeZeroBalances } = query;

    const from = parseDateUTC(fromDate);
    const to = endOfDay(parseDateUTC(toDate));

    const [incomeAccounts, expenseAccounts] = await Promise.all([
      prisma.account.findMany({
        where: { orgId: ctx.orgId, type: "INCOME", status: { in: ["ACTIVE", "INACTIVE"] } },
        orderBy: { code: "asc" },
      }),
      prisma.account.findMany({
        where: { orgId: ctx.orgId, type: "EXPENSE", status: { in: ["ACTIVE", "INACTIVE"] } },
        orderBy: { code: "asc" },
      }),
    ]);

    const allAccounts = [...incomeAccounts, ...expenseAccounts];
    const accountIds = allAccounts.map((a) => a.id);

    const postedTotals = await prisma.journalLine.groupBy({
      by: ["accountId"],
      where: {
        accountId: { in: accountIds },
        journal: {
          orgId: ctx.orgId,
          status: { in: ["POSTED", "REVERSED"] },
          entryDate: { gte: from, lte: to },
        },
      },
      _sum: {
        debit: true,
        credit: true,
      },
    });

    const totalsMap = new Map(
      postedTotals.map((row) => [
        row.accountId,
        {
          debit: Number(row._sum.debit ?? 0),
          credit: Number(row._sum.credit ?? 0),
        },
      ])
    );

    const revenue: PnlLine[] = [];
    const expenses: PnlLine[] = [];
    let totalRevenue = 0;
    let totalExpenses = 0;

    for (const acc of incomeAccounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // INCOME is credit-normal: credit increases, debit decreases
      const amount = totals.credit - totals.debit;

      if (amount !== 0 || includeZeroBalances) {
        revenue.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          amount,
        });
        totalRevenue += amount;
      }
    }

    for (const acc of expenseAccounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // EXPENSE is debit-normal: debit increases, credit decreases
      const amount = totals.debit - totals.credit;

      if (amount !== 0 || includeZeroBalances) {
        expenses.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          amount,
        });
        totalExpenses += amount;
      }
    }

    return {
      revenue,
      expenses,
      totalRevenue,
      totalExpenses,
      netProfit: totalRevenue - totalExpenses,
    };
  },

  async getBalanceSheet(ctx: TenantContext, query: BalanceSheetQuery) {
    assertTenantContext(ctx);
    const { asOfDate, includeZeroBalances } = query;

    const asOf = endOfDay(parseDateUTC(asOfDate));

    const [assetAccounts, liabilityAccounts, equityAccounts] = await Promise.all([
      prisma.account.findMany({
        where: { orgId: ctx.orgId, type: "ASSET", status: { in: ["ACTIVE", "INACTIVE"] } },
        orderBy: { code: "asc" },
      }),
      prisma.account.findMany({
        where: { orgId: ctx.orgId, type: "LIABILITY", status: { in: ["ACTIVE", "INACTIVE"] } },
        orderBy: { code: "asc" },
      }),
      prisma.account.findMany({
        where: { orgId: ctx.orgId, type: "EQUITY", status: { in: ["ACTIVE", "INACTIVE"] } },
        orderBy: { code: "asc" },
      }),
    ]);

    const allAccounts = [...assetAccounts, ...liabilityAccounts, ...equityAccounts];
    const accountIds = allAccounts.map((a) => a.id);

    const postedTotals = await prisma.journalLine.groupBy({
      by: ["accountId"],
      where: {
        accountId: { in: accountIds },
        journal: {
          orgId: ctx.orgId,
          status: { in: ["POSTED", "REVERSED"] },
          entryDate: { lte: asOf },
        },
      },
      _sum: {
        debit: true,
        credit: true,
      },
    });

    const totalsMap = new Map(
      postedTotals.map((row) => [
        row.accountId,
        {
          debit: Number(row._sum.debit ?? 0),
          credit: Number(row._sum.credit ?? 0),
        },
      ])
    );

    const assets: BalanceSheetLine[] = [];
    const liabilities: BalanceSheetLine[] = [];
    const equity: BalanceSheetLine[] = [];
    let totalAssets = 0;
    let totalLiabilities = 0;
    let totalEquity = 0;

    for (const acc of assetAccounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // ASSET is debit-normal
      const amount = totals.debit - totals.credit;

      if (amount !== 0 || includeZeroBalances) {
        assets.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          amount,
        });
        totalAssets += amount;
      }
    }

    for (const acc of liabilityAccounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // LIABILITY is credit-normal
      const amount = totals.credit - totals.debit;

      if (amount !== 0 || includeZeroBalances) {
        liabilities.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          amount,
        });
        totalLiabilities += amount;
      }
    }

    for (const acc of equityAccounts) {
      const totals = totalsMap.get(acc.id) ?? { debit: 0, credit: 0 };
      // EQUITY is credit-normal
      const amount = totals.credit - totals.debit;

      if (amount !== 0 || includeZeroBalances) {
        equity.push({
          accountId: acc.id,
          accountCode: acc.code,
          accountName: acc.name,
          accountType: acc.type,
          amount,
        });
        totalEquity += amount;
      }
    }

    // Net profit/loss from P&L is implicitly included in Retained Earnings (Equity)
    // For a proper balance sheet, we should compute net profit for the period and add to equity
    // But since we track all equity accounts including retained earnings via journal entries,
    // the balance should naturally balance if accounting is correct.

    return {
      assets,
      liabilities,
      equity,
      totalAssets,
      totalLiabilities,
      totalEquity,
      isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.0001,
    };
  },

  async getGstSummary(ctx: TenantContext, query: GstSummaryQuery) {
    assertTenantContext(ctx);
    const { fromDate, toDate } = query;

    const from = parseDateUTC(fromDate);
    const to = endOfDay(parseDateUTC(toDate));

    const transactions = await prisma.transaction.findMany({
      where: {
        orgId: ctx.orgId,
        status: { in: ["POSTED", "PARTIAL", "PAID"] },
        issueDate: { gte: from, lte: to },
        type: { in: ["SALES_INVOICE", "PURCHASE_BILL"] },
      },
      include: {
        party: {
          select: { name: true, gstin: true, placeOfSupply: true },
        },
      },
      orderBy: { issueDate: "asc" },
    });

    const intraStateMap = new Map<string, GstSummaryLine>();
    const interStateMap = new Map<string, GstSummaryLine>();

    for (const tx of transactions) {
      const partyKey = `${tx.party.gstin || "UR"}|${tx.party.placeOfSupply}|${tx.isInterState}`;

      const map = tx.isInterState ? interStateMap : intraStateMap;
      const existing = map.get(partyKey);

      const taxableValue = Number(tx.subtotal);
      const cgst = Number(tx.cgstTotal);
      const sgst = Number(tx.sgstTotal);
      const igst = Number(tx.igstTotal);
      const totalTax = Number(tx.taxTotal);

      if (existing) {
        existing.invoiceCount += 1;
        existing.taxableValue += taxableValue;
        existing.cgst += cgst;
        existing.sgst += sgst;
        existing.igst += igst;
        existing.totalTax += totalTax;
      } else {
        map.set(partyKey, {
          gstin: tx.party.gstin,
          partyName: tx.party.name,
          placeOfSupply: tx.party.placeOfSupply,
          isInterState: tx.isInterState,
          invoiceCount: 1,
          taxableValue,
          cgst,
          sgst,
          igst,
          totalTax,
        });
      }
    }

    const intraState = Array.from(intraStateMap.values()).sort((a, b) => a.partyName.localeCompare(b.partyName));
    const interState = Array.from(interStateMap.values()).sort((a, b) => a.partyName.localeCompare(b.partyName));

    const totals = {
      invoiceCount: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      totalTax: 0,
    };

    for (const line of [...intraState, ...interState]) {
      totals.invoiceCount += line.invoiceCount;
      totals.taxableValue += line.taxableValue;
      totals.cgst += line.cgst;
      totals.sgst += line.sgst;
      totals.igst += line.igst;
      totals.totalTax += line.totalTax;
    }

    return { intraState, interState, totals };
  },
};