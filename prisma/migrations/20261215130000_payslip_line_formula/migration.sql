-- Optional calculation formula on each payslip line (BASE, RATE, other line codes).
ALTER TABLE "PayslipLine" ADD COLUMN IF NOT EXISTS "formula" TEXT;
