-- Reusable calculation formula on payroll rubriques (synced across a user's companies).
ALTER TABLE "PayrollItem" ADD COLUMN IF NOT EXISTS "defaultFormula" TEXT;
