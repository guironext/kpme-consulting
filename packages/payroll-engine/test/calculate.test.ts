import { describe, expect, it } from "vitest";
import {
  buildRules,
  calculate,
  DEFAULT_FAMILY_REDUCTIONS,
  DEFAULT_ITS_BRACKETS,
  DEFAULT_LEGAL_RULES,
  DEFAULT_PAYROLL_ITEMS,
  DEFAULTS_EFFECTIVE_FROM,
  PayrollError,
  type PayrollContext,
  type PayrollResult,
} from "../src";

const rules = buildRules(
  {
    rules: DEFAULT_LEGAL_RULES.map((r) => ({
      code: r.code,
      value: r.value,
      effectiveFrom: DEFAULTS_EFFECTIVE_FROM,
    })),
    brackets: DEFAULT_ITS_BRACKETS.map((b) => ({ ...b, effectiveFrom: DEFAULTS_EFFECTIVE_FROM })),
    familyReductions: DEFAULT_FAMILY_REDUCTIONS.map((r) => ({
      ...r,
      effectiveFrom: DEFAULTS_EFFECTIVE_FROM,
    })),
  },
  "2026-12-31",
);

function context(overrides: Partial<PayrollContext> & { baseSalary?: number } = {}): PayrollContext {
  const { baseSalary = 300_000, ...rest } = overrides;
  return {
    period: { year: 2026, month: 12 },
    employee: { taxParts: 1, seniorityDate: "2026-01-01", cmuBeneficiaries: 0 },
    contract: { baseSalary, startDate: "2020-01-01", endDate: null },
    items: DEFAULT_PAYROLL_ITEMS,
    elements: [],
    ...rest,
  };
}

const amount = (r: PayrollResult, code: string) =>
  r.lines.find((l) => l.code === code)?.amount.toString();

describe("calculate – reference case A (300 000, 3 ans, transport)", () => {
  // Hand-computed reference (see comments), not derived from the engine.
  const result = calculate(
    context({
      employee: { taxParts: 1, seniorityDate: "2023-01-01", cmuBeneficiaries: 0 },
      elements: [{ itemCode: "5010", amount: 25_000 }],
    }),
    rules,
  );

  it("computes seniority at 3 % of the base", () => {
    expect(result.seniorityYears).toBe(3);
    expect(result.seniorityRate.toString()).toBe("0.03");
    expect(amount(result, "1020")).toBe("9000");
  });

  it("shows the hourly base just after the categorical salary, outside the gross", () => {
    const hourly = result.lines.find((line) => line.code === "1007");
    const salaryIndex = result.lines.findIndex((line) => line.code === "1000");
    const hourlyIndex = result.lines.findIndex((line) => line.code === "1007");
    expect(hourly?.label).toBe("Salaire base horaire");
    expect(hourly?.base?.toString()).toBe("173.33");
    expect(hourly?.amount.toString()).toBe("300000");
    expect(hourlyIndex).toBe(salaryIndex + 1);
    expect(hourly?.amount.toString()).toBe(
      hourly!.base!.mul(hourly!.rate!).toDecimalPlaces(0).toString(),
    );
  });

  it("computes the gross and the social/tax bases", () => {
    expect(result.totals.gross.toString()).toBe("309000"); // 300000 + 9000; transport stays off the brut
    expect(result.totals.cnpsBase.toString()).toBe("309000"); // transport excluded
    expect(result.totals.taxableGross.toString()).toBe("309000"); // transport exempt (<= 30000)
  });

  it("computes employee contributions", () => {
    expect(amount(result, "3030")).toBe("19467"); // 309000 × 6.3 %
    expect(amount(result, "3040")).toBe("500");
  });

  it("computes ITS on 80 % of the taxable gross", () => {
    expect(result.totals.itsBase.toString()).toBe("247200");
    // (240000-75000) × 16 % + (247200-240000) × 21 % = 26400 + 1512
    expect(amount(result, "4010")).toBe("27912");
  });

  it("computes the net pay", () => {
    // 309000 - 19467 - 500 - 27912 + 25000 transport
    expect(result.totals.netPay.toString()).toBe("286121");
  });

  it("computes employer charges with ceilings and explicit rounding", () => {
    expect(amount(result, "3034")).toBe("23793"); // 309000 × 7.7 %
    expect(amount(result, "3031")).toBe("4313"); // 75000 × 5.75 % = 4312.5 → half up
    expect(amount(result, "3032")).toBe("563"); // 75000 × 0.75 % = 562.5 → half up
    expect(amount(result, "3033")).toBe("1500"); // 75000 × 2 %
    expect(amount(result, "3041")).toBe("500");
    expect(amount(result, "2040")).toBe("1236");
    expect(amount(result, "2021")).toBe("3708");
    expect(amount(result, "2022")).toBe("3708"); // 309000 × 1.2 %
    expect(result.totals.employerCost.toString()).toBe("373321");
  });

  it("keeps base, rate and amount on contribution lines (explainability)", () => {
    const line = result.lines.find((l) => l.code === "3030");
    expect(line?.base?.toString()).toBe("309000");
    expect(line?.rate?.toString()).toBe("6.3");
  });
});

describe("calculate – family reduction and CMU dependants", () => {
  it("applies the family reduction and CMU beneficiaries (case B)", () => {
    const result = calculate(
      context({
        baseSalary: 1_000_000,
        employee: { taxParts: 3, seniorityDate: "2020-01-15", cmuBeneficiaries: 2 },
      }),
      rules,
    );
    expect(amount(result, "1020")).toBe("60000"); // 6 years → 2 % + 4 × 1 % = 6 %
    expect(result.totals.itsBase.toString()).toBe("848000"); // 1 060 000 × 80 %
    // 26400 + 117600 + 11520 = 155520, minus 22000 for 3 parts
    expect(result.itsFamilyReduction.toString()).toBe("22000");
    // ITS line = amount before RCF; RCF is a separate credit line; totals.its is net.
    expect(amount(result, "4010")).toBe("155520");
    expect(amount(result, "4011")).toBe("-22000");
    expect(result.totals.its.toString()).toBe("133520");
    expect(amount(result, "3040")).toBe("1500"); // 500 + 2 × 500
    expect(amount(result, "3041")).toBe("1500"); // 500 + 2 × 500
    expect(result.totals.netPay.toString()).toBe("858200");
  });

  it("omits ITS and RCF when ITS is not greater than RCF", () => {
    const result = calculate(
      context({ baseSalary: 80_000, employee: { taxParts: 5, seniorityDate: "2026-01-01" } }),
      rules,
    );
    expect(result.totals.its.toString()).toBe("0");
    expect(result.lines.find((l) => l.code === "4010")).toBeUndefined();
    expect(result.lines.find((l) => l.code === "4011")).toBeUndefined();
  });
});

describe("calculate – ceilings", () => {
  it("caps the CNPS pension base at the legal ceiling (case C)", () => {
    const result = calculate(context({ baseSalary: 3_000_000 }), rules);
    expect(result.totals.cnpsBase.toString()).toBe("3000000");
    const pension = result.lines.find((l) => l.code === "3030");
    expect(pension?.base?.toString()).toBe("1647315");
    expect(pension?.amount.toString()).toBe("103781"); // 103 780.845 → half up
  });

  it("caps the seniority rate", () => {
    const result = calculate(
      context({ employee: { taxParts: 1, seniorityDate: "1980-01-01" } }),
      rules,
    );
    expect(result.seniorityRate.toString()).toBe("0.25");
  });

  it("pays no seniority bonus before the minimum years", () => {
    const result = calculate(
      context({ employee: { taxParts: 1, seniorityDate: "2025-01-01" } }),
      rules,
    );
    expect(amount(result, "1020")).toBeUndefined();
  });
});

describe("calculate – elements", () => {
  it("computes overtime with the legal premiums (case D)", () => {
    // 173 330 / 173.33 = 1 000 FCFA per hour
    const result = calculate(
      context({
        baseSalary: 173_330,
        elements: [
          { itemCode: "1019", quantity: 10 },
          { itemCode: "1031", quantity: 4 },
        ],
      }),
      rules,
    );
    expect(amount(result, "1019")).toBe("11500");
    expect(amount(result, "1031")).toBe("6000");
    expect(result.totals.gross.toString()).toBe("190830");
  });

  it("deducts unpaid absences from the gross (case F)", () => {
    const result = calculate(
      context({ elements: [{ itemCode: "1010", quantity: 3 }] }),
      rules,
    );
    expect(amount(result, "1010")).toBe("-30000");
    expect(result.totals.gross.toString()).toBe("270000");
  });

  it("counts benefits in kind in the gross then deducts them from the net (case I)", () => {
    const result = calculate(
      context({ elements: [{ itemCode: "1106", amount: 20_000 }] }),
      rules,
    );
    expect(result.totals.gross.toString()).toBe("320000");
    expect(amount(result, "2070")).toBe("20000");
    const without = calculate(context(), rules);
    // Same net except for the extra taxes/contributions caused by the benefit.
    expect(result.totals.netPay.lessThan(without.totals.netPay)).toBe(true);
  });

  it("deducts advances after tax without changing the tax base", () => {
    const base = calculate(context(), rules);
    const result = calculate(context({ elements: [{ itemCode: "2010", amount: 50_000 }] }), rules);
    expect(result.totals.taxableGross.toString()).toBe(base.totals.taxableGross.toString());
    expect(result.totals.netPay.toString()).toBe(base.totals.netPay.minus(50_000).toString());
  });

  it("warns on a negative net pay", () => {
    const result = calculate(
      context({ elements: [{ itemCode: "2030", amount: 900_000 }] }),
      rules,
    );
    expect(result.warnings.map((w) => w.code)).toContain("NET_NEGATIVE");
  });

  it("rejects an unknown item", () => {
    expect(() => calculate(context({ elements: [{ itemCode: "NOPE", amount: 1 }] }), rules)).toThrow(
      PayrollError,
    );
  });
});

describe("calculate – proration", () => {
  it("prorates the salary for a mid-month entry (case E)", () => {
    const result = calculate(
      context({
        baseSalary: 310_000,
        contract: { baseSalary: 310_000, startDate: "2026-12-16", endDate: null },
      }),
      rules,
    );
    expect(amount(result, "1000")).toBe("160000"); // 16 / 31 days
    expect(result.warnings.map((w) => w.code)).toContain("PARTIAL_PERIOD");
  });

  it("prorates the salary for an exit", () => {
    const result = calculate(
      context({
        baseSalary: 310_000,
        contract: { baseSalary: 310_000, startDate: "2020-01-01", endDate: "2026-12-15" },
      }),
      rules,
    );
    expect(amount(result, "1000")).toBe("150000"); // 15 / 31 days
  });

  it("fails when there is no contract in the period", () => {
    expect(() =>
      calculate(
        context({ contract: { baseSalary: 1, startDate: "2027-01-01", endDate: null } }),
        rules,
      ),
    ).toThrow(/Aucun contrat/);
  });
});

describe("rules versioning", () => {
  const rows = DEFAULT_LEGAL_RULES.map((r) => ({
    code: r.code,
    value: r.value,
    effectiveFrom: DEFAULTS_EFFECTIVE_FROM,
  }));
  const source = {
    rules: [
      ...rows,
      { code: "CNPS_PENSION_EMPLOYEE_RATE", value: "0.07", effectiveFrom: "2026-07-01" },
    ],
    brackets: DEFAULT_ITS_BRACKETS.map((b) => ({ ...b, effectiveFrom: DEFAULTS_EFFECTIVE_FROM })),
    familyReductions: [],
  };

  it("uses the rule in force at the period date", () => {
    expect(buildRules(source, "2026-06-30").cnps.pensionEmployeeRate.toString()).toBe("0.063");
    expect(buildRules(source, "2026-07-01").cnps.pensionEmployeeRate.toString()).toBe("0.07");
  });

  it("fails loudly when a parameter is missing", () => {
    expect(() => buildRules(source, "2023-01-01")).toThrow(/manquant/);
  });
});

describe("determinism", () => {
  it("returns identical results for identical inputs", () => {
    const ctx = context({ elements: [{ itemCode: "1031", quantity: 7 }] });
    const a = calculate(ctx, rules);
    const b = calculate(ctx, rules);
    expect(a.totals.netPay.toString()).toBe(b.totals.netPay.toString());
    expect(a.lines.map((l) => l.amount.toString())).toEqual(b.lines.map((l) => l.amount.toString()));
  });

  it("only produces whole-FCFA amounts", () => {
    const result = calculate(
      context({
        baseSalary: 333_333,
        elements: [{ itemCode: "1031", quantity: 7.5 }],
      }),
      rules,
    );
    for (const line of result.lines) expect(line.amount.isInteger()).toBe(true);
  });
});
