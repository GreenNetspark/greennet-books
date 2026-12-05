import React from "react";
import Link from "next/link";
import { IconBook, IconShieldCheck } from "@tabler/icons-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Minimal Enterprise Header */}
      <header className="h-14 border-b border-border bg-[#1e2639] text-white flex items-center justify-between px-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 focus:outline-none">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-white shadow-xs">
            <IconBook className="size-5" stroke={1.8} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-[15px] tracking-tight text-white">
              GreenNet Books
            </span>
            <span className="hidden sm:inline text-xs text-slate-300">
              by GreenNetSpark
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 text-xs text-slate-300">
          <IconShieldCheck className="size-4 text-emerald-400" stroke={1.75} />
          <span>Multi-Tenant Cloud Accounting</span>
        </div>
      </header>

      {/* Centered Auth Card Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
