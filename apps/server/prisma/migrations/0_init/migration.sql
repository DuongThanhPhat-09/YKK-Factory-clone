-- CreateTable
CREATE TABLE "Factory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "disclaimer" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Building" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "factoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    CONSTRAINT "Building_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "Factory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Floor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "buildingId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Floor_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "floorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    CONSTRAINT "Department_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductionLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "departmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "ProductionLine_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "buildingId" TEXT NOT NULL,
    "floorId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "idealRate" REAL NOT NULL,
    "targetRate" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    CONSTRAINT "Machine_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Machine_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "ProductionLine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MachineState" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "machineId" TEXT NOT NULL,
    "simMinute" REAL NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    CONSTRAINT "MachineState_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SensorReading" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "machineId" TEXT NOT NULL,
    "simMinute" REAL NOT NULL,
    "temperature" REAL NOT NULL,
    "vibration" REAL NOT NULL,
    "power" REAL NOT NULL,
    CONSTRAINT "SensorReading_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductionRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "machineId" TEXT NOT NULL,
    "simMinute" REAL NOT NULL,
    "plannedMin" REAL NOT NULL,
    "operatingMin" REAL NOT NULL,
    "downtimeMin" REAL NOT NULL,
    "idleMin" REAL NOT NULL,
    "idealCycleMin" REAL NOT NULL,
    "totalCount" REAL NOT NULL,
    "goodCount" REAL NOT NULL,
    "energyKwh" REAL NOT NULL,
    CONSTRAINT "ProductionRecord_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DowntimeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "machineId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startMinute" REAL NOT NULL,
    "endMinute" REAL,
    CONSTRAINT "DowntimeEvent_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Alarm" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "machineId" TEXT,
    "buildingId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "simMinute" REAL NOT NULL,
    "acknowledgedAt" REAL,
    "resolvedAt" REAL
);

-- CreateTable
CREATE TABLE "MaintenanceTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "machineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "dueMinute" REAL NOT NULL,
    "durationMin" REAL NOT NULL,
    "autoStart" BOOLEAN NOT NULL DEFAULT false,
    "startedAt" REAL,
    "completedAt" REAL,
    "notes" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "MaintenanceTask_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warehouseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "pallets" INTEGER NOT NULL,
    "maxPallets" INTEGER NOT NULL,
    "simMinute" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "WarehouseMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "warehouseId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "slot" INTEGER NOT NULL,
    "simMinute" REAL NOT NULL
);

-- CreateTable
CREATE TABLE "ProductRoute" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "disclaimer" TEXT NOT NULL,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "definition" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "SimulationScenario" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "definition" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "SimulationRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "scenarioId" TEXT,
    "seed" INTEGER NOT NULL,
    "simMinute" REAL NOT NULL,
    "snapshot" TEXT,
    "result" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "FactoryLayout" (
    "machineId" TEXT NOT NULL PRIMARY KEY,
    "x" REAL NOT NULL,
    "z" REAL NOT NULL,
    "rotation" REAL NOT NULL,
    "isCustom" BOOLEAN NOT NULL DEFAULT false
);

-- CreateIndex
CREATE INDEX "MachineState_machineId_simMinute_idx" ON "MachineState"("machineId", "simMinute");

-- CreateIndex
CREATE INDEX "SensorReading_machineId_simMinute_idx" ON "SensorReading"("machineId", "simMinute");

-- CreateIndex
CREATE INDEX "SensorReading_simMinute_idx" ON "SensorReading"("simMinute");

-- CreateIndex
CREATE INDEX "ProductionRecord_simMinute_idx" ON "ProductionRecord"("simMinute");

-- CreateIndex
CREATE INDEX "ProductionRecord_machineId_simMinute_idx" ON "ProductionRecord"("machineId", "simMinute");

-- CreateIndex
CREATE INDEX "DowntimeEvent_startMinute_idx" ON "DowntimeEvent"("startMinute");

-- CreateIndex
CREATE INDEX "Alarm_status_idx" ON "Alarm"("status");

-- CreateIndex
CREATE INDEX "Alarm_simMinute_idx" ON "Alarm"("simMinute");

-- CreateIndex
CREATE INDEX "MaintenanceTask_machineId_idx" ON "MaintenanceTask"("machineId");

-- CreateIndex
CREATE INDEX "WarehouseMovement_warehouseId_simMinute_idx" ON "WarehouseMovement"("warehouseId", "simMinute");

