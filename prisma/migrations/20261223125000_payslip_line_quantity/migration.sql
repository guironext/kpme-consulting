-- Nombre on a bulletin line, used by the gratification formula BASE × TAUX × NOMBRE.
ALTER TABLE "PayslipLine" ADD COLUMN "quantity" DECIMAL(12, 4);
