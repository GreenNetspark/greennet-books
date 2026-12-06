# GitHub Copilot Instructions — GreenNet Books

Before proposing next steps or writing code in this workspace:

1. Read `AGENTS.md` and `GREENNET_BOOKS_MASTER_PRODUCT_CONTEXT.md` (focus on **Part 2 — What Is Already Built**, **Part 15 — Engineering Rules**, and **Part 16 — Roadmap**).
2. Inspect `apps/web/prisma/schema.prisma`, `apps/web/src/modules/`, `apps/web/src/app/api/`, and `apps/web/src/config/navigation.ts` so your answer reflects the actual code on disk.
3. Follow `DESIGN.md` for all UI work (Tailwind CSS v4, shadcn/ui, React Hook Form + Zod, TanStack Table).

## Core Rules
- **Single GL & Contacts:** Post all accounting entries through `apps/web/src/modules/accounting/service.ts` and store all parties (Customers, Vendors, Farmers, Buyers) in `Party` + `PartyRole`.
- **Money Precision:** Use `apps/web/src/modules/accounting/money.ts` and `NUMERIC(20,4)` — never JS floats.
- **Transactions & Tenant Isolation:** Always authenticate via `src/shared/auth/session.ts`, scope every query by `orgId`, validate inputs with Zod, and wrap multi-step financial mutations in `prisma.$transaction`.
- **Thin API Routes:** Keep business logic in `apps/web/src/modules/<domain>/service.ts`, not in route handlers or React components.
- **Verification:** Run `npm run build` and `npm run lint` from the repository root after changes. Never read, print, or commit `.env` files.
