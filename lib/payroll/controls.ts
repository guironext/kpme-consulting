/**
 * Automatic payroll controls. Pure functions: easy to test, no database.
 */
export interface ControlAlert {
  code: "NET_NEGATIVE" | "NET_VARIATION" | "NO_CONTRACT" | "CALC_ERROR" | "ZERO_GROSS";
  severity: "ERROR" | "WARNING";
  employeeId: string | null;
  message: string;
}

/** Month-over-month net variation (fraction) above which a warning is raised. */
export const NET_VARIATION_THRESHOLD = 0.3;

export function checkPayslip(input: {
  employeeId: string;
  label: string;
  netPay: number;
  gross: number;
  previousNetPay: number | null;
}): ControlAlert[] {
  const alerts: ControlAlert[] = [];
  if (input.netPay < 0) {
    alerts.push({
      code: "NET_NEGATIVE",
      severity: "ERROR",
      employeeId: input.employeeId,
      message: `${input.label} : net à payer négatif (${Math.round(input.netPay)} FCFA).`,
    });
  }
  if (input.gross === 0) {
    alerts.push({
      code: "ZERO_GROSS",
      severity: "WARNING",
      employeeId: input.employeeId,
      message: `${input.label} : brut nul.`,
    });
  }
  if (input.previousNetPay !== null && input.previousNetPay > 0) {
    const variation = (input.netPay - input.previousNetPay) / input.previousNetPay;
    if (Math.abs(variation) > NET_VARIATION_THRESHOLD) {
      alerts.push({
        code: "NET_VARIATION",
        severity: "WARNING",
        employeeId: input.employeeId,
        message: `${input.label} : écart de ${(variation * 100).toFixed(0)} % du net par rapport au mois précédent.`,
      });
    }
  }
  return alerts;
}
