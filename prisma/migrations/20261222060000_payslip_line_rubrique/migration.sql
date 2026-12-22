-- The bulletin Section list can place a line in any rubrique, including Non imposable.
ALTER TABLE "PayslipLine" ADD COLUMN "rubrique" TEXT;
