-- CreateEnum
CREATE TYPE "PaymentDirection" AS ENUM ('INCOMING', 'OUTGOING');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('INVOICE_PAYMENT', 'CUSTOMER_ADVANCE', 'BILL_PAYMENT', 'VENDOR_ADVANCE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'DEMAND_DRAFT', 'PAYMENT_LINK');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('POSTED', 'VOID');

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "branchId" UUID,
    "partyId" UUID NOT NULL,
    "settlementAccountId" UUID NOT NULL,
    "journalId" UUID,
    "paymentNumber" VARCHAR(40) NOT NULL,
    "direction" "PaymentDirection" NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paymentDate" DATE NOT NULL,
    "amount" DECIMAL(20,4) NOT NULL,
    "allocatedAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "unallocatedAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "referenceNumber" VARCHAR(80),
    "chequeDate" DATE,
    "bankName" VARCHAR(120),
    "notes" VARCHAR(1000),
    "status" "PaymentStatus" NOT NULL DEFAULT 'POSTED',
    "createdBy" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "journalId" UUID,
    "amount" DECIMAL(20,4) NOT NULL,
    "allocatedAt" DATE NOT NULL,
    "notes" VARCHAR(500),
    "status" "PaymentStatus" NOT NULL DEFAULT 'POSTED',
    "createdBy" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payment_orgId_direction_status_idx" ON "Payment"("orgId", "direction", "status");

-- CreateIndex
CREATE INDEX "Payment_orgId_kind_status_idx" ON "Payment"("orgId", "kind", "status");

-- CreateIndex
CREATE INDEX "Payment_orgId_partyId_idx" ON "Payment"("orgId", "partyId");

-- CreateIndex
CREATE INDEX "Payment_orgId_paymentDate_idx" ON "Payment"("orgId", "paymentDate");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orgId_paymentNumber_key" ON "Payment"("orgId", "paymentNumber");

-- CreateIndex
CREATE INDEX "PaymentAllocation_orgId_paymentId_idx" ON "PaymentAllocation"("orgId", "paymentId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_orgId_transactionId_idx" ON "PaymentAllocation"("orgId", "transactionId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_settlementAccountId_fkey" FOREIGN KEY ("settlementAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "Journal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "Journal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
