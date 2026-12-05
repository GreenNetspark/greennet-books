import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { LoadingState } from "@/components/shared/LoadingState";
import { getAuthSession } from "@/shared/auth/session";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAuthSession();

  if (!session) {
    redirect("/auth/sign-in");
  }

  if (!session.activeOrganization) {
    redirect("/onboarding");
  }

  return (
    <AppShell session={session}>
      <Suspense fallback={<LoadingState rows={8} />}>
        {children}
      </Suspense>
    </AppShell>
  );
}
