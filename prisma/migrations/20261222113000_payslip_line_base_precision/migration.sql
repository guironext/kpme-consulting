-- Hourly salary rates need the same precision as the Taux column.
ALTER TABLE "PayslipLine" ALTER COLUMN "base" TYPE DECIMAL(16, 6);
