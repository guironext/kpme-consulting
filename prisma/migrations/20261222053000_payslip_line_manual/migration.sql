-- Lines added by a gestionnaire stay on the bulletin, whatever its type.
ALTER TABLE "PayslipLine" ADD COLUMN "manual" BOOLEAN NOT NULL DEFAULT false;

UPDATE "PayslipLine"
SET "manual" = true
WHERE "label" = 'Nouvelle ligne';
