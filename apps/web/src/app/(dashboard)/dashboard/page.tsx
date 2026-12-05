import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, UserPlus, ArrowRight, IndianRupee, ShieldCheck, BookOpen } from "lucide-react";
import { getAuthSession } from "@/shared/auth/session";
import { prisma } from "@/shared/database";
import { formatCurrency } from "@/lib/formatters";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getAuthSession();
  const orgId = session?.activeOrganization?.orgId;

  let totalCustomers = 0;
  let activeCustomers = 0;
  let businessCount = 0;
  let individualCount = 0;
  let totalReceivables = 0;
  let accountCount = 0;

  if (orgId) {
    const [active, total, business, individual, receivablesAgg, accounts] =
      await Promise.all([
        prisma.party.count({
          where: { orgId, status: "ACTIVE", roles: { some: { role: "CUSTOMER" } } },
        }),
        prisma.party.count({
          where: { orgId, status: { in: ["ACTIVE", "INACTIVE"] }, roles: { some: { role: "CUSTOMER" } } },
        }),
        prisma.party.count({
          where: { orgId, status: "ACTIVE", type: "BUSINESS", roles: { some: { role: "CUSTOMER" } } },
        }),
        prisma.party.count({
          where: { orgId, status: "ACTIVE", type: "INDIVIDUAL", roles: { some: { role: "CUSTOMER" } } },
        }),
        prisma.party.aggregate({
          where: { orgId, status: { in: ["ACTIVE", "INACTIVE"] }, roles: { some: { role: "CUSTOMER" } } },
          _sum: { openingBalance: true },
        }),
        prisma.account.count({
          where: { orgId, status: "ACTIVE" },
        }),
      ]);

    activeCustomers = active;
    totalCustomers = total;
    businessCount = business;
    individualCount = individual;
    totalReceivables = Number(receivablesAgg._sum.openingBalance ?? 0);
    accountCount = accounts;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          session?.activeOrganization
            ? `Financial and operational overview for ${session.activeOrganization.name}.`
            : "Consolidated financial and accounting overview for GreenNet Books."
        }
        actions={
          <Button render={<Link href="/customers/new" />}>
            <UserPlus className="size-4 mr-2" />
            Create Customer
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Opening Receivables</CardTitle>
            <IndianRupee className="size-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{formatCurrency(totalReceivables)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              From {totalCustomers} customer {totalCustomers === 1 ? "record" : "records"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Chart of Accounts</CardTitle>
            <BookOpen className="size-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{accountCount}</div>
            <p className="text-xs text-muted-foreground mt-1">Active ledger accounts seeded</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Active Customers</CardTitle>
            <Users className="size-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{activeCustomers}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {individualCount} individual, {businessCount} business
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">GST Status</CardTitle>
            <ShieldCheck className="size-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">
              {session?.activeOrganization?.gstin ? "Registered" : "Configured"}
            </div>
            <p className="text-xs text-muted-foreground mt-1 font-mono">
              {session?.activeOrganization?.gstin || "GSTIN not added"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-dashed bg-muted/20">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Customers Module Connected to Neon</CardTitle>
          <CardDescription>
            Customers now persist directly to Neon PostgreSQL with tenant isolation, GSTIN validation, and duplicate checks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button render={<Link href="/customers" className="gap-2" />}>
            Go to Customer List
            <ArrowRight className="size-4" />
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
