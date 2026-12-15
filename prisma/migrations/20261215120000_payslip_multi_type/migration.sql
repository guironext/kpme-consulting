-- Allow several bulletins per employee/period (normal, congés, gratification).
ALTER TYPE "PayslipType" ADD VALUE IF NOT EXISTS 'CONGES';
ALTER TYPE "PayslipType" ADD VALUE IF NOT EXISTS 'GRATIFICATION';

DROP INDEX IF EXISTS "Payslip_periodId_employeeId_sequence_key";

CREATE UNIQUE INDEX "Payslip_periodId_employeeId_type_sequence_key"
  ON "Payslip"("periodId", "employeeId", "type", "sequence");
