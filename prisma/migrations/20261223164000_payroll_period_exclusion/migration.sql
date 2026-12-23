-- Salarié retiré d'un cycle : le calcul de cette période l'ignore.
CREATE TABLE "PayrollPeriodExclusion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollPeriodExclusion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PayrollPeriodExclusion_periodId_employeeId_key" ON "PayrollPeriodExclusion"("periodId", "employeeId");

CREATE INDEX "PayrollPeriodExclusion_organizationId_periodId_idx" ON "PayrollPeriodExclusion"("organizationId", "periodId");

ALTER TABLE "PayrollPeriodExclusion" ADD CONSTRAINT "PayrollPeriodExclusion_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "PayrollPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PayrollPeriodExclusion" ADD CONSTRAINT "PayrollPeriodExclusion_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
