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
