-- Closed bulletins can be aligned inside one transaction.
-- Disabling the lock trigger takes an exclusive table lock and stalls every other bulletin.
CREATE OR REPLACE FUNCTION payroll_child_lock() RETURNS trigger AS $$
DECLARE
  target_period text;
  period_status text;
BEGIN
  IF current_setting('nova.allow_closed_payslip_write', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'PayslipLine' THEN
    SELECT "periodId" INTO target_period FROM "Payslip"
      WHERE id = COALESCE(NEW."payslipId", OLD."payslipId");
  ELSE
    target_period := COALESCE(NEW."periodId", OLD."periodId");
  END IF;

  IF target_period IS NOT NULL THEN
    SELECT status::text INTO period_status FROM "PayrollPeriod" WHERE id = target_period;
    IF period_status = 'CLOSED' THEN
      RAISE EXCEPTION 'Payroll period is closed: % on % is not allowed', TG_OP, TG_TABLE_NAME;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE "Payslip" ENABLE TRIGGER "Payslip_closed_lock";
ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock";
ALTER TABLE "PayrollVariable" ENABLE TRIGGER "PayrollVariable_closed_lock";
