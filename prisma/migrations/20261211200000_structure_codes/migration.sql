-- AlterTable
ALTER TABLE "Establishment" ADD COLUMN "code" TEXT;
ALTER TABLE "Position" ADD COLUMN "code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Establishment_organizationId_code_key" ON "Establishment"("organizationId", "code");
CREATE UNIQUE INDEX "Department_organizationId_code_key" ON "Department"("organizationId", "code");
CREATE UNIQUE INDEX "Position_organizationId_code_key" ON "Position"("organizationId", "code");
