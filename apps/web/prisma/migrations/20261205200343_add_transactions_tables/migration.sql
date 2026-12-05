-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('SALES_INVOICE', 'PURCHASE_BILL', 'CREDIT_NOTE', 'DEBIT_NOTE');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('DRAFT', 'POSTED', 'PARTIAL', 'PAID', 'VOID');

-- CreateTable
CREATE TABLE "Transaction" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "branchId" UUID,
    "partyId" UUID NOT NULL,
    "warehouseId" UUID,
    "journalId" UUID,
    "type" "TransactionType" NOT NULL,
    "documentNumber" VARCHAR(40) NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE,
    "placeOfSupply" VARCHAR(80) NOT NULL,
    "isInterState" BOOLEAN NOT NULL DEFAULT false,
    "status" "TransactionStatus" NOT NULL DEFAULT 'DRAFT',
    "subtotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "cgstTotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "sgstTotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "igstTotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "taxTotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "amountPaid" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "balanceDue" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "notes" VARCHAR(1000),
    "createdBy" UUID,
    "postedBy" UUID,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionLine" (
    "id" UUID NOT NULL,
    "transactionId" UUID NOT NULL,
    "productId" UUID,
    "unitId" UUID,
    "accountId" UUID,
    "description" VARCHAR(300) NOT NULL,
    "hsnSacCode" VARCHAR(16),
    "quantity" DECIMAL(20,4) NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgstAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "sgstAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "igstAmount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Transaction_orgId_type_status_idx" ON "Transaction"("orgId", "type", "status");

-- CreateIndex
CREATE INDEX "Transaction_orgId_partyId_idx" ON "Transaction"("orgId", "partyId");

-- CreateIndex
CREATE INDEX "Transaction_orgId_issueDate_idx" ON "Transaction"("orgId", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_orgId_type_documentNumber_key" ON "Transaction"("orgId", "type", "documentNumber");

-- CreateIndex
CREATE INDEX "TransactionLine_transactionId_idx" ON "TransactionLine"("transactionId");

-- CreateIndex
CREATE INDEX "TransactionLine_productId_idx" ON "TransactionLine"("productId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "Journal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLine" ADD CONSTRAINT "TransactionLine_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLine" ADD CONSTRAINT "TransactionLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLine" ADD CONSTRAINT "TransactionLine_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionLine" ADD CONSTRAINT "TransactionLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
