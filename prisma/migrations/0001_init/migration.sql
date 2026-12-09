-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('ADMIN', 'WAREHOUSE', 'COORDINATOR', 'TECHNICIAN');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('HQ_STOCK', 'STAGING', 'REPAIR_BENCH', 'REFURBISHED', 'TRANSIT', 'SCHOOL_LAB', 'SCHOOL_SPARES', 'SCRAP');

-- CreateEnum
CREATE TYPE "TrackingMode" AS ENUM ('SERIALIZED', 'BULK');

-- CreateEnum
CREATE TYPE "ItemCategory" AS ENUM ('MINI_PC', 'MONITOR', 'KEYBOARD', 'MOUSE', 'POWER_ADAPTER', 'CABLE', 'SPARE_PART', 'OTHER');

-- CreateEnum
CREATE TYPE "ComponentStatus" AS ENUM ('IN_STOCK', 'STAGED', 'IN_TRANSIT_OUT', 'DEPLOYED', 'IN_TRANSIT_IN', 'INSPECTING', 'IN_REPAIR', 'QC_TESTING', 'REFURBISHED', 'SCRAPPED_RMA');

-- CreateEnum
CREATE TYPE "StationStatus" AS ENUM ('ACTIVE', 'INCOMPLETE', 'RETIRED');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('IN', 'DEPLOY_OUT', 'COLLECT_IN', 'REPAIR_CONSUME', 'WARRANTY_REPLACE_OUT', 'RETURN_TO_SCHOOL', 'SALVAGE_IN', 'TRANSFER', 'ADJUSTMENT', 'SCRAP');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('COLLECTED', 'INSPECTING', 'SCHOOL_NOTIFIED', 'IN_REPAIR', 'QC_TESTING', 'READY_TO_RETURN', 'CLOSED');

-- CreateEnum
CREATE TYPE "ServiceDecision" AS ENUM ('PENDING', 'FIX', 'REPLACE_NEW', 'OUT_OF_WARRANTY');

-- CreateEnum
CREATE TYPE "ReplacementType" AS ENUM ('FIRST_YEAR_WARRANTY', 'PAID');

-- CreateTable
CREATE TABLE "StaffUser" (
    "id" TEXT NOT NULL,
    "supabaseAuthId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'WAREHOUSE',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "rmaTerms" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Founder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organization" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Founder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "School" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "province" TEXT,
    "address" TEXT,
    "focalPerson" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "School_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LocationType" NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "parentId" TEXT,
    "schoolId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemCatalog" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "ItemCategory" NOT NULL,
    "trackingMode" "TrackingMode" NOT NULL DEFAULT 'SERIALIZED',
    "minStockLevel" INTEGER NOT NULL DEFAULT 5,
    "unitCost" DECIMAL(12,2),
    "supplierId" TEXT,
    "specs" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockBalance" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deployment" (
    "id" TEXT NOT NULL,
    "deploymentNo" TEXT NOT NULL,
    "founderId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "labLocationId" TEXT NOT NULL,
    "handoverDate" TIMESTAMP(3) NOT NULL,
    "warrantyMonths" INTEGER NOT NULL DEFAULT 12,
    "stationCount" INTEGER NOT NULL DEFAULT 1,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Deployment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabStation" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "founderId" TEXT,
    "deploymentId" TEXT,
    "status" "StationStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabStation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComponentUnit" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "assetTag" TEXT,
    "status" "ComponentStatus" NOT NULL DEFAULT 'IN_STOCK',
    "locationId" TEXT NOT NULL,
    "stationId" TEXT,
    "founderId" TEXT,
    "supplierId" TEXT,
    "deploymentId" TEXT,
    "unitCost" DECIMAL(12,2),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warrantyStart" TIMESTAMP(3),
    "warrantyEnd" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComponentUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "componentUnitId" TEXT,
    "fromLocationId" TEXT,
    "toLocationId" TEXT,
    "movementType" "MovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "note" TEXT,
    "performedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceTicket" (
    "id" TEXT NOT NULL,
    "ticketNo" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "stationId" TEXT,
    "componentUnitId" TEXT NOT NULL,
    "reportedIssue" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warrantyEligible" BOOLEAN,
    "inspectionNotes" TEXT,
    "decision" "ServiceDecision" NOT NULL DEFAULT 'PENDING',
    "schoolNotifiedAt" TIMESTAMP(3),
    "schoolNotificationNote" TEXT,
    "qcPassedAt" TIMESTAMP(3),
    "qcNotes" TEXT,
    "status" "TicketStatus" NOT NULL DEFAULT 'COLLECTED',
    "technicianId" TEXT,
    "createdById" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairPartUsage" (
    "id" TEXT NOT NULL,
    "serviceTicketId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "componentUnitId" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitCost" DECIMAL(12,2),
    "stockMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairPartUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReplacementRecord" (
    "id" TEXT NOT NULL,
    "serviceTicketId" TEXT NOT NULL,
    "oldComponentId" TEXT NOT NULL,
    "newComponentId" TEXT NOT NULL,
    "replacementType" "ReplacementType" NOT NULL DEFAULT 'FIRST_YEAR_WARRANTY',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplacementRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_supabaseAuthId_key" ON "StaffUser"("supabaseAuthId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_email_key" ON "StaffUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "School_code_key" ON "School"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Location_code_key" ON "Location"("code");

-- CreateIndex
CREATE INDEX "Location_type_idx" ON "Location"("type");

-- CreateIndex
CREATE INDEX "Location_schoolId_idx" ON "Location"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "ItemCatalog_sku_key" ON "ItemCatalog"("sku");

-- CreateIndex
CREATE INDEX "ItemCatalog_category_idx" ON "ItemCatalog"("category");

-- CreateIndex
CREATE INDEX "ItemCatalog_trackingMode_idx" ON "ItemCatalog"("trackingMode");

-- CreateIndex
CREATE INDEX "StockBalance_locationId_idx" ON "StockBalance"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "StockBalance_itemId_locationId_key" ON "StockBalance"("itemId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "Deployment_deploymentNo_key" ON "Deployment"("deploymentNo");

-- CreateIndex
CREATE INDEX "Deployment_founderId_idx" ON "Deployment"("founderId");

-- CreateIndex
CREATE INDEX "Deployment_schoolId_idx" ON "Deployment"("schoolId");

-- CreateIndex
CREATE INDEX "Deployment_labLocationId_idx" ON "Deployment"("labLocationId");

-- CreateIndex
CREATE INDEX "LabStation_status_idx" ON "LabStation"("status");

-- CreateIndex
CREATE INDEX "LabStation_founderId_idx" ON "LabStation"("founderId");

-- CreateIndex
CREATE UNIQUE INDEX "LabStation_locationId_stationCode_key" ON "LabStation"("locationId", "stationCode");

-- CreateIndex
CREATE UNIQUE INDEX "ComponentUnit_serialNumber_key" ON "ComponentUnit"("serialNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ComponentUnit_assetTag_key" ON "ComponentUnit"("assetTag");

-- CreateIndex
CREATE INDEX "ComponentUnit_itemId_idx" ON "ComponentUnit"("itemId");

-- CreateIndex
CREATE INDEX "ComponentUnit_status_idx" ON "ComponentUnit"("status");

-- CreateIndex
CREATE INDEX "ComponentUnit_locationId_idx" ON "ComponentUnit"("locationId");

-- CreateIndex
CREATE INDEX "ComponentUnit_stationId_idx" ON "ComponentUnit"("stationId");

-- CreateIndex
CREATE INDEX "ComponentUnit_founderId_idx" ON "ComponentUnit"("founderId");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_idx" ON "StockMovement"("itemId");

-- CreateIndex
CREATE INDEX "StockMovement_componentUnitId_idx" ON "StockMovement"("componentUnitId");

-- CreateIndex
CREATE INDEX "StockMovement_movementType_idx" ON "StockMovement"("movementType");

-- CreateIndex
CREATE INDEX "StockMovement_createdAt_idx" ON "StockMovement"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceTicket_ticketNo_key" ON "ServiceTicket"("ticketNo");

-- CreateIndex
CREATE INDEX "ServiceTicket_status_idx" ON "ServiceTicket"("status");

-- CreateIndex
CREATE INDEX "ServiceTicket_schoolId_idx" ON "ServiceTicket"("schoolId");

-- CreateIndex
CREATE INDEX "ServiceTicket_componentUnitId_idx" ON "ServiceTicket"("componentUnitId");

-- CreateIndex
CREATE INDEX "ServiceTicket_decision_idx" ON "ServiceTicket"("decision");

-- CreateIndex
CREATE UNIQUE INDEX "RepairPartUsage_stockMovementId_key" ON "RepairPartUsage"("stockMovementId");

-- CreateIndex
CREATE INDEX "RepairPartUsage_serviceTicketId_idx" ON "RepairPartUsage"("serviceTicketId");

-- CreateIndex
CREATE INDEX "RepairPartUsage_itemId_idx" ON "RepairPartUsage"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "ReplacementRecord_serviceTicketId_key" ON "ReplacementRecord"("serviceTicketId");

-- CreateIndex
CREATE INDEX "ReplacementRecord_oldComponentId_idx" ON "ReplacementRecord"("oldComponentId");

-- CreateIndex
CREATE INDEX "ReplacementRecord_newComponentId_idx" ON "ReplacementRecord"("newComponentId");

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemCatalog" ADD CONSTRAINT "ItemCatalog_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deployment" ADD CONSTRAINT "Deployment_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deployment" ADD CONSTRAINT "Deployment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deployment" ADD CONSTRAINT "Deployment_labLocationId_fkey" FOREIGN KEY ("labLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deployment" ADD CONSTRAINT "Deployment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "StaffUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabStation" ADD CONSTRAINT "LabStation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabStation" ADD CONSTRAINT "LabStation_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabStation" ADD CONSTRAINT "LabStation_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "Deployment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "LabStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComponentUnit" ADD CONSTRAINT "ComponentUnit_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "Deployment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_componentUnitId_fkey" FOREIGN KEY ("componentUnitId") REFERENCES "ComponentUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_toLocationId_fkey" FOREIGN KEY ("toLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "StaffUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTicket" ADD CONSTRAINT "ServiceTicket_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTicket" ADD CONSTRAINT "ServiceTicket_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "LabStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTicket" ADD CONSTRAINT "ServiceTicket_componentUnitId_fkey" FOREIGN KEY ("componentUnitId") REFERENCES "ComponentUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTicket" ADD CONSTRAINT "ServiceTicket_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTicket" ADD CONSTRAINT "ServiceTicket_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "StaffUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairPartUsage" ADD CONSTRAINT "RepairPartUsage_serviceTicketId_fkey" FOREIGN KEY ("serviceTicketId") REFERENCES "ServiceTicket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairPartUsage" ADD CONSTRAINT "RepairPartUsage_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ItemCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairPartUsage" ADD CONSTRAINT "RepairPartUsage_componentUnitId_fkey" FOREIGN KEY ("componentUnitId") REFERENCES "ComponentUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepairPartUsage" ADD CONSTRAINT "RepairPartUsage_stockMovementId_fkey" FOREIGN KEY ("stockMovementId") REFERENCES "StockMovement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementRecord" ADD CONSTRAINT "ReplacementRecord_serviceTicketId_fkey" FOREIGN KEY ("serviceTicketId") REFERENCES "ServiceTicket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementRecord" ADD CONSTRAINT "ReplacementRecord_oldComponentId_fkey" FOREIGN KEY ("oldComponentId") REFERENCES "ComponentUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementRecord" ADD CONSTRAINT "ReplacementRecord_newComponentId_fkey" FOREIGN KEY ("newComponentId") REFERENCES "ComponentUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

