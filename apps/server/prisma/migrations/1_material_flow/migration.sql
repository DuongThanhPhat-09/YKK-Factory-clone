-- CreateTable
CREATE TABLE "MaterialType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "kind" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "ProcessStage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "departmentIds" TEXT NOT NULL,
    "batchQty" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "isInspection" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "BillOfMaterials" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "stageId" TEXT NOT NULL,
    "productId" TEXT,
    "inputType" TEXT NOT NULL,
    "inputBuffer" TEXT NOT NULL,
    "inputUnit" TEXT NOT NULL,
    "perUnit" REAL NOT NULL,
    "outputType" TEXT NOT NULL,
    "outputBuffer" TEXT NOT NULL,
    "outputUnit" TEXT NOT NULL,
    "yield" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "TransportRoute" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "minutes" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "MaterialBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "material" TEXT NOT NULL,
    "product" TEXT,
    "unit" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "initialQuantity" REAL NOT NULL,
    "rejected" REAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "machineId" TEXT,
    "destination" TEXT,
    "buffer" TEXT,
    "slot" INTEGER,
    "stage" TEXT,
    "createdMinute" REAL NOT NULL,
    "updatedMinute" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "BatchLink" (
    "parentId" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "simMinute" REAL NOT NULL,

    PRIMARY KEY ("parentId", "childId")
);

-- CreateTable
CREATE TABLE "ProductionJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "machineId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "good" REAL NOT NULL,
    "rejected" REAL NOT NULL,
    "startMinute" REAL NOT NULL,
    "endMinute" REAL
);

-- CreateTable
CREATE TABLE "MaterialMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchId" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "startMinute" REAL NOT NULL,
    "endMinute" REAL
);

-- CreateTable
CREATE TABLE "ProductionEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "simMinute" REAL NOT NULL,
    "type" TEXT NOT NULL,
    "machineId" TEXT,
    "batchId" TEXT,
    "quantity" REAL,
    "unit" TEXT,
    "related" TEXT NOT NULL DEFAULT '',
    "note" TEXT
);

-- CreateTable
CREATE TABLE "QualityResult" (
    "batchId" TEXT NOT NULL PRIMARY KEY,
    "machineId" TEXT NOT NULL,
    "simMinute" REAL NOT NULL,
    "inspected" REAL NOT NULL,
    "good" REAL NOT NULL,
    "rejected" REAL NOT NULL,
    "defectRate" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "MaterialInventory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "material" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "inTransit" REAL NOT NULL,
    "capacity" REAL NOT NULL,
    "batches" INTEGER NOT NULL,
    "simMinute" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "FlowSample" (
    "simMinute" REAL NOT NULL PRIMARY KEY,
    "data" TEXT NOT NULL
);

-- CreateIndex
CREATE INDEX "MaterialBatch_status_updatedMinute_idx" ON "MaterialBatch"("status", "updatedMinute");

-- CreateIndex
CREATE INDEX "MaterialBatch_material_idx" ON "MaterialBatch"("material");

-- CreateIndex
CREATE INDEX "MaterialBatch_createdMinute_idx" ON "MaterialBatch"("createdMinute");

-- CreateIndex
CREATE INDEX "BatchLink_childId_idx" ON "BatchLink"("childId");

-- CreateIndex
CREATE INDEX "BatchLink_simMinute_idx" ON "BatchLink"("simMinute");

-- CreateIndex
CREATE INDEX "ProductionJob_machineId_startMinute_idx" ON "ProductionJob"("machineId", "startMinute");

-- CreateIndex
CREATE INDEX "ProductionJob_startMinute_idx" ON "ProductionJob"("startMinute");

-- CreateIndex
CREATE INDEX "MaterialMovement_batchId_idx" ON "MaterialMovement"("batchId");

-- CreateIndex
CREATE INDEX "MaterialMovement_startMinute_idx" ON "MaterialMovement"("startMinute");

-- CreateIndex
CREATE INDEX "ProductionEvent_simMinute_idx" ON "ProductionEvent"("simMinute");

-- CreateIndex
CREATE INDEX "ProductionEvent_batchId_idx" ON "ProductionEvent"("batchId");

-- CreateIndex
CREATE INDEX "ProductionEvent_type_simMinute_idx" ON "ProductionEvent"("type", "simMinute");

-- CreateIndex
CREATE INDEX "QualityResult_simMinute_idx" ON "QualityResult"("simMinute");

