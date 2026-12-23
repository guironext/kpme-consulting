import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

export interface PayslipPdfData {
  company: {
    name: string;
    legalName: string | null;
    sigle: string | null;
    cnpsNumber: string | null;
    taxId: string | null;
    rccm: string | null;
    address: string | null;
    city: string | null;
    email: string | null;
    phone: string | null;
    logoDataUrl: string | null;
  };
  period: { year: number; month: number; start: string; end: string };
  provisional: boolean;
  number: string;
  paymentLabel: string;
  employee: Record<string, string | null>;
  lines: Array<{
    code: string;
    label: string;
    section: string;
    base: string | null;
    rate: string | null;
    quantity?: string | null;
    amount: string;
    note: string | null;
    /** Hors brut imposable : shown under the Non imposable rubrique when the amount is greater than 0. */
    nonImposable?: boolean;
    /** Shown under Exceptionnelle on a bulletin de congés. */
    exceptional?: boolean;
  }>;
  payslipType?: string;
  totals: {
    gross: string;
    employeeContributions: string;
    its: string;
    deductions: string;
    netPay: string;
    netTaxable: string;
    employerContributions: string;
    employerTaxes: string;
    employerCost: string;
  };
  cumuls: {
    periodGross: string;
    periodEmployeeCharges: string;
    periodEmployerCharges: string;
    periodNetTaxable: string;
    periodBenefitsInKind: string;
    periodHours: string;
    periodOvertimeHours: string;
    yearGross: string;
    yearEmployeeCharges: string;
    yearEmployerCharges: string;
    yearNetTaxable: string;
    yearBenefitsInKind: string;
    yearHours: string;
    yearOvertimeHours: string;
  };
  leave: {
    taken: string;
    remaining: string;
    accrued: string;
    periods?: Array<{ start: string; end: string }>;
  } | null;
}

/** Sage Paie CI style: Arial Narrow, blue dotted fills, dual salarial/patronal grid. */
const BLACK = "#000000";
const GRAY = "#333333";
const MUTED = "#555555";
const RULE = "#222222";
const COL = "#9a9a9a";
const BLUE = "#6ba3c7";
const BLUE_SOFT = "#d6e8f2";

const fontDir = path.join(process.cwd(), "lib/pdf/fonts");
Font.register({
  family: "ArialNarrow",
  fonts: [
    { src: path.join(fontDir, "ArialNarrow.ttf"), fontWeight: "normal" },
    { src: path.join(fontDir, "ArialNarrow-Bold.ttf"), fontWeight: "bold" },
  ],
});

const s = StyleSheet.create({
  page: {
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 10,
    fontSize: 8,
    fontFamily: "ArialNarrow",
    color: BLACK,
    flexDirection: "column",
  },

  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 3 },
  brand: { flexDirection: "row", gap: 8, width: "54%" },
  logo: { width: 78, height: 52, objectFit: "contain" },
  companyName: { fontSize: 12, fontFamily: "ArialNarrow", fontWeight: "bold", letterSpacing: 0.2 },
  companyMeta: { fontSize: 7.5, marginTop: 1.5, color: GRAY },
  titleWrap: { width: "44%", alignItems: "flex-end" },
  title: { fontSize: 22, fontFamily: "ArialNarrow", fontWeight: "bold", letterSpacing: 1.2 },
  titleConges: { fontSize: 13, fontFamily: "ArialNarrow", fontWeight: "bold", letterSpacing: 0.2, textAlign: "right" },
  periodLine: { fontSize: 9, marginTop: 4, textAlign: "right" },
  provisional: { marginTop: 3, color: "#b00000", fontFamily: "ArialNarrow", fontWeight: "bold", fontSize: 8.5 },

  hair: { borderBottomWidth: 0.6, borderBottomColor: BLUE, borderBottomStyle: "dotted", marginVertical: 5 },

  mid: { flexDirection: "row", marginTop: 2, marginBottom: 7, gap: 10 },
  leftInfo: { flex: 1.15 },
  conv: { fontSize: 8, marginBottom: 5, color: MUTED },
  infoGrid: { flexDirection: "row", gap: 6 },
  infoCol: { flex: 1 },
  infoLine: { flexDirection: "row", marginBottom: 3 },
  infoLabel: { width: 74, fontSize: 7.5, color: MUTED },
  infoValue: { flex: 1, fontSize: 8, fontFamily: "ArialNarrow", fontWeight: "bold" },
  addressBox: {
    width: 210,
    borderWidth: 1,
    borderColor: BLUE,
    borderStyle: "dotted",
    backgroundColor: BLUE_SOFT,
    paddingVertical: 8,
    paddingHorizontal: 8,
    minHeight: 86,
  },
  addressName: { fontSize: 10.5, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 4 },
  addressLine: { fontSize: 8, marginBottom: 2 },

  table: { borderWidth: 0.7, borderColor: RULE, flexGrow: 1 },
  dualHead: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: RULE },
  dualPad: { width: "42%" },
  dualSal: {
    width: "33%",
    textAlign: "center",
    fontSize: 7,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2,
    borderLeftWidth: 0.5,
    borderLeftColor: RULE,
    backgroundColor: BLUE_SOFT,
  },
  dualPat: {
    width: "25%",
    textAlign: "center",
    fontSize: 7,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2,
    borderLeftWidth: 0.5,
    borderLeftColor: RULE,
    backgroundColor: BLUE_SOFT,
  },
  thead: {
    flexDirection: "row",
    borderBottomWidth: 0.7,
    borderBottomColor: RULE,
    backgroundColor: BLUE_SOFT,
  },
  th: {
    fontSize: 7,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 3,
    paddingHorizontal: 2,
    textAlign: "center",
  },
  tr: { flexDirection: "row", minHeight: 13.5 },
  sectionRow: {
    flexDirection: "row",
    minHeight: 13.5,
    alignItems: "center",
    backgroundColor: BLUE_SOFT,
    borderBottomWidth: 0.4,
    borderBottomColor: COL,
  },
  sectionTitle: {
    fontSize: 7.2,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  td: { fontSize: 7.2, paddingVertical: 2, paddingHorizontal: 2 },
  tdCode: { fontSize: 7.2, paddingVertical: 2, paddingHorizontal: 2, fontFamily: "ArialNarrow", fontWeight: "bold" },
  vRule: { borderLeftWidth: 0.4, borderLeftColor: COL },
  left: { textAlign: "left" },
  right: { textAlign: "right" },
  center: { textAlign: "center" },
  bold: { fontFamily: "ArialNarrow", fontWeight: "bold" },

  cCode: { width: "6%" },
  cDes: { width: "20%" },
  cNb: { width: "5%" },
  cBase: { width: "10%" },
  cTauxS: { width: "6%" },
  cGain: { width: "14%" },
  cRetS: { width: "13%" },
  cTauxP: { width: "7%" },
  cRetP: { width: "19%" },

  totalRow: {
    flexDirection: "row",
    borderTopWidth: 0.7,
    borderTopColor: RULE,
    borderBottomWidth: 0.7,
    borderBottomColor: RULE,
    minHeight: 16,
    alignItems: "center",
  },
  totalLabel: {
    width: "47%",
    fontSize: 8.5,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  totalBox: {
    borderWidth: 0.9,
    borderColor: RULE,
    paddingVertical: 1.5,
    paddingHorizontal: 2,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    fontSize: 7.2,
    textAlign: "right",
  },

  bottom: { flexDirection: "row", marginTop: 8, gap: 6 },
  cumuls: { flex: 1, borderWidth: 0.7, borderColor: RULE },
  boxHead: {
    backgroundColor: BLUE_SOFT,
    borderBottomWidth: 0.6,
    borderBottomColor: RULE,
    paddingVertical: 2,
    paddingHorizontal: 4,
    fontSize: 7.5,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
  },
  cumulsHead: { flexDirection: "row", backgroundColor: BLUE_SOFT, borderBottomWidth: 0.5, borderBottomColor: RULE },
  cumulsRow: { flexDirection: "row", borderBottomWidth: 0.35, borderBottomColor: COL },
  cumLab: { width: "11%", paddingVertical: 3, paddingHorizontal: 3, fontSize: 6.5, fontFamily: "ArialNarrow", fontWeight: "bold" },
  cumCell: { width: "12.71%", paddingVertical: 3, paddingHorizontal: 1.5, fontSize: 5.6, textAlign: "right", borderLeftWidth: 0.35, borderLeftColor: COL },
  cumHeadCell: {
    width: "12.71%",
    paddingVertical: 2.5,
    paddingHorizontal: 1,
    fontSize: 5.6,
    textAlign: "center",
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    borderLeftWidth: 0.35,
    borderLeftColor: COL,
  },
  netBox: {
    width: 132,
    borderWidth: 1.6,
    borderColor: RULE,
    paddingVertical: 12,
    paddingHorizontal: 5,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: BLUE_SOFT,
  },
  netLabel: { fontSize: 9, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 6, letterSpacing: 0.4 },
  netValue: { fontSize: 11, fontFamily: "ArialNarrow", fontWeight: "bold", textAlign: "center" },

  footRow: { flexDirection: "row", marginTop: 7, gap: 5 },
  leaveBox: { flex: 1.15, borderWidth: 0.7, borderColor: RULE },
  leaveDates: { flex: 0.95, borderWidth: 0.7, borderColor: RULE, padding: 5, minHeight: 62 },
  signBox: { width: 150, borderWidth: 0.7, borderColor: RULE, padding: 5, minHeight: 62 },
  leaveCell: { paddingVertical: 2.2, paddingHorizontal: 3, borderBottomWidth: 0.3, borderBottomColor: COL, fontSize: 7 },
  legal: { marginTop: 6, fontSize: 6.5, color: MUTED },
});

function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1].slice(2)}`;
}

function seniority(hireIso: string | null | undefined, asOfIso: string): string {
  if (!hireIso) return "—";
  const hire = new Date(`${hireIso.slice(0, 10)}T00:00:00.000Z`);
  const asOf = new Date(`${asOfIso.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(hire.getTime()) || Number.isNaN(asOf.getTime()) || asOf < hire) return "—";
  let months =
    (asOf.getUTCFullYear() - hire.getUTCFullYear()) * 12 + (asOf.getUTCMonth() - hire.getUTCMonth());
  if (asOf.getUTCDate() < hire.getUTCDate()) months -= 1;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years <= 0 && rem <= 0) return "—";
  if (years <= 0) return `${rem} mois`;
  if (rem <= 0) return `${years} an(s)`;
  return `${years} an(s) et ${rem} mois`;
}

/** Payslip money amount: 10 000F CFA. */
function fcfa(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const grouped = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 })
    .format(Math.round(n))
    .replace(/[\u202f\u00a0]/g, " ");
  return `${grouped}F CFA`;
}

/** Drop trailing zeros after the comma: 173,330 → 173,33 and 173,000 → 173. */
function trimPrintedDecimals(value: string): string {
  if (!value.includes(",")) return value;
  return value.replace(/0+$/, "").replace(/,$/, "");
}

function groupedInteger(value: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 })
    .format(value)
    .replace(/[\u202f\u00a0]/g, " ");
}

function baseFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) return "";
  const [integer, decimals] = n.toFixed(3).split(".");
  return trimPrintedDecimals(`${groupedInteger(Number(integer))},${decimals}`);
}

function rateFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) return "";
  return trimPrintedDecimals(n.toFixed(4).replace(".", ","));
}

function formatLeaveDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year.slice(2)}`;
}

function hoursFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(String(value).replace(",", "."));
  if (!Number.isFinite(n)) return "";
  return trimPrintedDecimals(n.toFixed(2).replace(".", ","));
}

function printedNumber(value: string | null | undefined, fallback = ""): string {
  if (!value) return fallback;
  return hoursFmt(value) || value;
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={s.infoLine}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value || ""}</Text>
    </View>
  );
}

type MergedRow = {
  key: string;
  code: string;
  label: string;
  nombre: string;
  base: string;
  tauxS: string;
  gain: string;
  retS: string;
  tauxP: string;
  retP: string;
  kind: "earning" | "charge";
};

/** Keep a zero amount visible. An empty cell would hide a rubrique that is simply unused this month. */
function pdfAmount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return fcfa(0);
  return fcfa(value);
}

function mergeLines(lines: PayslipPdfData["lines"]): MergedRow[] {
  const order: string[] = [];
  const map = new Map<string, MergedRow>();

  for (const l of lines) {
    if (l.nonImposable || l.exceptional) continue;
    const amount = Number(l.amount);
    const isGain = l.section === "EARNING";
    const isEmp =
      l.section === "EMPLOYEE_CONTRIBUTION" || l.section === "TAX" || l.section === "DEDUCTION";
    const isPat = l.section === "EMPLOYER_CONTRIBUTION" || l.section === "EMPLOYER_TAX";
    if (!isGain && !isEmp && !isPat) continue;

    const key = isGain ? `gain:${l.code}:${l.label}` : `chg:${l.code}`;
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        code: l.code,
        label: l.label,
        nombre: "",
        base: "",
        tauxS: "",
        gain: "",
        retS: "",
        tauxP: "",
        retP: "",
        kind: isGain ? "earning" : "charge",
      };
      map.set(key, row);
      order.push(key);
    } else if (!row.label && l.label) {
      row.label = l.label;
    }

    if (l.quantity) row.nombre = baseFmt(l.quantity);
    if (l.base) row.base = baseFmt(l.base);
    if (isGain) {
      if (l.rate) row.tauxS = rateFmt(l.rate);
      row.gain = pdfAmount(Math.abs(amount));
    } else if (isEmp) {
      row.kind = "charge";
      if (l.rate) row.tauxS = rateFmt(l.rate);
      if (amount < 0) {
        row.gain = pdfAmount(Math.abs(amount));
        row.retS = "";
      } else {
        row.retS = pdfAmount(amount);
      }
    } else if (isPat) {
      row.kind = "charge";
      if (l.rate) row.tauxP = rateFmt(l.rate);
      row.retP = pdfAmount(amount);
      if (!row.label) row.label = l.label;
    }
  }

  return order.map((k) => map.get(k)!);
}

function exceptionalRows(lines: PayslipPdfData["lines"]): MergedRow[] {
  const rows: MergedRow[] = [];
  for (const l of lines) {
    if (!l.exceptional) continue;
    const amount = Number(l.amount);
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    rows.push({
      key: `ex:${l.code}:${l.label}:${rows.length}`,
      code: l.code,
      label: l.label,
      nombre: "",
      base: l.base ? baseFmt(l.base) : "",
      tauxS: l.rate ? rateFmt(l.rate) : "",
      gain: pdfAmount(Math.abs(safeAmount)),
      retS: "",
      tauxP: "",
      retP: "",
      kind: "earning",
    });
  }
  return rows;
}

/** Non-imposable lines appear only when the amount is greater than 0. */
function nonImposableRows(lines: PayslipPdfData["lines"]): MergedRow[] {
  const rows: MergedRow[] = [];
  for (const l of lines) {
    if (!l.nonImposable) continue;
    const rawAmount = Number(l.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;
    const safeAmount = rawAmount;
    const isGain = l.section === "EARNING" || safeAmount < 0;
    rows.push({
      key: `ni:${l.code}:${l.label}:${rows.length}`,
      code: l.code,
      label: l.label,
      nombre: "",
      base: l.base ? baseFmt(l.base) : "",
      tauxS: l.rate ? rateFmt(l.rate) : "",
      gain: isGain ? pdfAmount(Math.abs(safeAmount)) : "",
      retS: isGain ? "" : pdfAmount(safeAmount),
      tauxP: "",
      retP: "",
      kind: isGain ? "earning" : "charge",
    });
  }
  return rows;
}

function Cell({
  width,
  children,
  right,
  bold,
  code,
}: {
  width: { width: string };
  children?: string;
  right?: boolean;
  bold?: boolean;
  code?: boolean;
}) {
  const textStyle = [
    code ? s.tdCode : s.td,
    right ? s.right : s.left,
    ...(bold ? [s.bold] : []),
  ];
  return (
    <View style={[width, s.vRule]}>
      <Text style={textStyle}>{children ?? ""}</Text>
    </View>
  );
}

function PayslipPage({ data }: { data: PayslipPdfData }) {
  const e = data.employee;
  const companyTitle = (data.company.legalName || data.company.name).toUpperCase();
  const nonImposableDeductions = data.lines
    .filter((line) => line.nonImposable && line.section === "DEDUCTION")
    .reduce((sum, line) => sum + Number(line.amount), 0);
  const employeeCharges =
    Number(data.totals.employeeContributions) +
    Number(data.totals.its) +
    Number(data.totals.deductions) -
    nonImposableDeductions;
  const employerCharges = Number(data.totals.employerContributions) + Number(data.totals.employerTaxes);
  const rows = mergeLines(data.lines);
  const nonImposable = nonImposableRows(data.lines);
  const exceptional = data.payslipType === "CONGES" ? exceptionalRows(data.lines) : [];
  const category = e.category || "";
  const horaire = printedNumber(e.monthlyHours, "173,33");
  const fullName = `${e.lastName ?? ""} ${e.firstName ?? ""}`.trim() || "—";

  const cumCols = [
    "Salaire brut",
    "Charges salariales",
    "Charges patronales",
    "Avantages en nature",
    "Net imposable",
    "Heures travaillées",
    "Heures supplémentaires",
  ] as const;

  const periodVals = [
    fcfa(data.cumuls.periodGross),
    fcfa(data.cumuls.periodEmployeeCharges),
    fcfa(data.cumuls.periodEmployerCharges),
    fcfa(data.cumuls.periodBenefitsInKind),
    fcfa(data.cumuls.periodNetTaxable),
    hoursFmt(data.cumuls.periodHours) || data.cumuls.periodHours,
    hoursFmt(data.cumuls.periodOvertimeHours) || data.cumuls.periodOvertimeHours || "0",
  ];
  const yearVals = [
    fcfa(data.cumuls.yearGross),
    fcfa(data.cumuls.yearEmployeeCharges),
    fcfa(data.cumuls.yearEmployerCharges),
    fcfa(data.cumuls.yearBenefitsInKind),
    fcfa(data.cumuls.yearNetTaxable),
    hoursFmt(data.cumuls.yearHours) || data.cumuls.yearHours,
    hoursFmt(data.cumuls.yearOvertimeHours) || data.cumuls.yearOvertimeHours || "0",
  ];

  return (
    <Page size="A4" style={s.page}>
      {/* Header */}
      <View style={s.header}>
        <View style={s.brand}>
          {data.company.logoDataUrl ? <Image src={data.company.logoDataUrl} style={s.logo} /> : null}
          <View>
            <Text style={s.companyName}>{companyTitle}</Text>
            {data.company.email ? <Text style={s.companyMeta}>Mail : {data.company.email}</Text> : null}
            {data.company.phone ? <Text style={s.companyMeta}>Tel : {data.company.phone}</Text> : null}
            <Text style={s.companyMeta}>
              {[
                data.company.cnpsNumber ? `CNPS : ${data.company.cnpsNumber}` : null,
                data.company.taxId ? `CC N : ${data.company.taxId}` : null,
              ]
                .filter(Boolean)
                .join("          ")}
            </Text>
            {data.company.rccm ? <Text style={s.companyMeta}>RCCM : {data.company.rccm}</Text> : null}
          </View>
        </View>
        <View style={s.titleWrap}>
          <Text
            style={
              data.payslipType === "CONGES" ||
              data.payslipType === "EMPLOYER" ||
              data.payslipType === "GRATIFICATION"
                ? s.titleConges
                : s.title
            }
          >
            {data.payslipType === "CONGES"
              ? "Bulletin de paie - Congé"
              : data.payslipType === "EMPLOYER"
                ? "Bulletin - Paie - Employer"
                : data.payslipType === "GRATIFICATION"
                  ? "BULLETIN DE PAIE- Gratification"
                  : "BULLETIN  DE  PAIE"}
          </Text>
          <Text style={s.periodLine}>
            Période du {shortDate(data.period.start)} au {shortDate(data.period.end)}
          </Text>
          <Text style={s.periodLine}>
            Paiement le {shortDate(data.period.end)}
            {data.paymentLabel ? ` ${data.paymentLabel}` : ""}
          </Text>
          {data.provisional ? <Text style={s.provisional}>PROVISOIRE — NON VALIDÉ</Text> : null}
        </View>
      </View>

      <View style={s.hair} />

      {/* Identity */}
      <View style={s.mid}>
        <View style={s.leftInfo}>
          <Text style={s.conv}>Conv. coll. {e.collectiveAgreement || ""}</Text>
          <View style={s.infoGrid}>
            <View style={s.infoCol}>
              <Info label="N° Séc.Soc." value={e.cnpsNumber} />
              <Info label="Ancienneté" value={seniority(e.hireDate, data.period.end)} />
              <Info label="Emploi" value={e.position} />
              <Info label="Qualification" value={e.qualification || e.position} />
              <Info label="Département" value={e.department} />
              <Info label="Catégorie" value={e.categoryLabel || ""} />
            </View>
            <View style={s.infoCol}>
              <Info label="Matricule" value={e.matricule} />
              <Info label="Indice" value={category} />
              <Info label="Niveau" value={category} />
              <Info label="Coef." value={category} />
              <Info label="Horaire" value={horaire} />
              <Info label="Parts" value={printedNumber(e.taxParts, e.taxParts || "")} />
            </View>
          </View>
        </View>
        <View style={s.addressBox}>
          <Text style={s.addressName}>{fullName}</Text>
          {e.phone ? <Text style={s.addressLine}>Cel : {e.phone}</Text> : null}
          {e.email ? <Text style={s.addressLine}>Mail : {e.email}</Text> : null}
          {e.address ? <Text style={s.addressLine}>{e.address}</Text> : null}
        </View>
      </View>

      {/* Main table */}
      <View style={s.table}>
        <View style={s.dualHead}>
          <View style={s.dualPad} />
          <Text style={s.dualSal}>Part salariale</Text>
          <Text style={s.dualPat}>Part patronale</Text>
        </View>
        <View style={s.thead}>
          <View style={s.cCode}>
            <Text style={s.th}>N°</Text>
          </View>
          <View style={[s.cDes, s.vRule]}>
            <Text style={[s.th, s.left]}>Désignation</Text>
          </View>
          <View style={[s.cNb, s.vRule]}>
            <Text style={s.th}>Nombre</Text>
          </View>
          <View style={[s.cBase, s.vRule]}>
            <Text style={s.th}>Base</Text>
          </View>
          <View style={[s.cTauxS, s.vRule]}>
            <Text style={s.th}>Taux</Text>
          </View>
          <View style={[s.cGain, s.vRule]}>
            <Text style={s.th}>Gain</Text>
          </View>
          <View style={[s.cRetS, s.vRule]}>
            <Text style={s.th}>Retenue</Text>
          </View>
          <View style={[s.cTauxP, s.vRule]}>
            <Text style={s.th}>Taux</Text>
          </View>
          <View style={[s.cRetP, s.vRule]}>
            <Text style={s.th}>Retenue</Text>
          </View>
        </View>

        {(() => {
          const firstCharge = rows.findIndex((r) => r.kind === "charge");
          const lastCharge =
            firstCharge === -1
              ? -1
              : rows.reduce((acc, r, i) => (r.kind === "charge" ? i : acc), firstCharge);
          const head = firstCharge === -1 ? rows : rows.slice(0, firstCharge);
          const mid = firstCharge === -1 ? [] : rows.slice(firstCharge, lastCharge + 1);
          const tail = firstCharge === -1 ? [] : rows.slice(lastCharge + 1);
          // Non-imposable heading and lines use the A4 grid only when a line is greater than 0.
          const exceptionalSlots = exceptional.length > 0 ? exceptional.length + 1 : 0;
          const nonImposableSlots = nonImposable.length > 0 ? nonImposable.length + 1 : 0;
          const fillerCount = Math.max(0, 28 - rows.length - nonImposableSlots - exceptionalSlots);
          const renderRow = (r: MergedRow) => (
            <View key={r.key} style={s.tr} wrap={false}>
              <Cell width={s.cCode} code>
                {r.code}
              </Cell>
              <Cell width={s.cDes}>{r.label}</Cell>
              <Cell width={s.cNb} right>
                {r.nombre}
              </Cell>
              <Cell width={s.cBase} right>
                {r.base}
              </Cell>
              <Cell width={s.cTauxS} right>
                {r.tauxS}
              </Cell>
              <Cell width={s.cGain} right>
                {r.gain}
              </Cell>
              <Cell width={s.cRetS} right>
                {r.retS}
              </Cell>
              <Cell width={s.cTauxP} right>
                {r.tauxP}
              </Cell>
              <Cell width={s.cRetP} right>
                {r.retP}
              </Cell>
            </View>
          );
          return (
            <>
              {head.map(renderRow)}
              {exceptional.length > 0 ? (
                <>
                  <View style={s.sectionRow} wrap={false}>
                    <Text style={s.sectionTitle}>Exceptionnelle</Text>
                  </View>
                  {exceptional.map(renderRow)}
                </>
              ) : null}
              <View style={s.totalRow} wrap={false}>
                <Text style={s.totalLabel}>Total Brut</Text>
                <View style={{ width: "14%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{fcfa(data.totals.gross)}</Text>
                </View>
                <View style={{ width: "13%" }} />
                <View style={{ width: "7%" }} />
                <View style={{ width: "19%" }} />
              </View>
              {mid.map(renderRow)}
              <View style={[s.totalRow, { borderTopWidth: 0.7 }]} wrap={false}>
                <Text style={s.totalLabel}>Total Cotisations</Text>
                <View style={{ width: "14%" }} />
                <View style={{ width: "13%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{fcfa(employeeCharges)}</Text>
                </View>
                <View style={{ width: "7%" }} />
                <View style={{ width: "19%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{fcfa(employerCharges)}</Text>
                </View>
              </View>
              {tail.map(renderRow)}
              {nonImposable.length > 0 ? (
                <>
                  <View style={s.sectionRow} wrap={false}>
                    <Text style={s.sectionTitle}>Non imposable</Text>
                  </View>
                  {nonImposable.map(renderRow)}
                </>
              ) : null}
              {Array.from({ length: fillerCount }, (_, i) => (
                <View key={`fill-${i}`} style={s.tr} wrap={false}>
                  <Cell width={s.cCode} code>
                    {" "}
                  </Cell>
                  <Cell width={s.cDes}>{" "}</Cell>
                  <Cell width={s.cNb}>{" "}</Cell>
                  <Cell width={s.cBase}>{" "}</Cell>
                  <Cell width={s.cTauxS}>{" "}</Cell>
                  <Cell width={s.cGain}>{" "}</Cell>
                  <Cell width={s.cRetS}>{" "}</Cell>
                  <Cell width={s.cTauxP}>{" "}</Cell>
                  <Cell width={s.cRetP}>{" "}</Cell>
                </View>
              ))}
            </>
          );
        })()}
      </View>

      {/* Cumuls + Net */}
      <View style={s.bottom} wrap={false}>
        <View style={s.cumuls}>
          <Text style={s.boxHead}>Cumuls</Text>
          <View style={s.cumulsHead}>
            <Text style={s.cumLab}> </Text>
            {cumCols.map((c) => (
              <Text key={c} style={s.cumHeadCell}>
                {c}
              </Text>
            ))}
          </View>
          <View style={s.cumulsRow}>
            <Text style={s.cumLab}>Période</Text>
            {periodVals.map((v, i) => (
              <Text key={`p-${i}`} style={s.cumCell}>
                {v}
              </Text>
            ))}
          </View>
          <View style={[s.cumulsRow, { borderBottomWidth: 0 }]}>
            <Text style={s.cumLab}>Année</Text>
            {yearVals.map((v, i) => (
              <Text key={`y-${i}`} style={s.cumCell}>
                {v}
              </Text>
            ))}
          </View>
        </View>
        <View style={s.netBox}>
          <Text style={s.netLabel}>NET À PAYER</Text>
          <Text style={s.netValue}>{fcfa(data.totals.netPay)}</Text>
        </View>
      </View>

      {/* Leave + signature */}
      <View style={s.footRow} wrap={false}>
        <View style={s.leaveBox}>
          <Text style={s.boxHead}>Compteurs</Text>
          <View style={{ flexDirection: "row" }}>
            <View style={{ width: "34%" }}>
              <Text style={[s.leaveCell, s.bold]}> </Text>
              <Text style={s.leaveCell}>Congés</Text>
              <Text style={s.leaveCell}>Repos compensateur</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.35, borderLeftColor: COL }}>
              <Text style={[s.leaveCell, s.bold, s.center]}>Pris</Text>
              <Text style={[s.leaveCell, s.center]}>{hoursFmt(data.leave?.taken) || data.leave?.taken || "0"}</Text>
              <Text style={[s.leaveCell, s.center]}>0</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.35, borderLeftColor: COL }}>
              <Text style={[s.leaveCell, s.bold, s.center]}>Restant</Text>
              <Text style={[s.leaveCell, s.center]}>
                {hoursFmt(data.leave?.remaining) || data.leave?.remaining || "0"}
              </Text>
              <Text style={[s.leaveCell, s.center]}>0</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.35, borderLeftColor: COL }}>
              <Text style={[s.leaveCell, s.bold, s.center]}>Acquis</Text>
              <Text style={[s.leaveCell, s.center]}>
                {hoursFmt(data.leave?.accrued) || data.leave?.accrued || "0"}
              </Text>
              <Text style={[s.leaveCell, s.center]}>0</Text>
            </View>
          </View>
        </View>
        <View style={s.leaveDates}>
          <Text style={{ fontSize: 7, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 4 }}>
            Dates de congés
          </Text>
          {[0, 1, 2].map((index) => {
            const period = data.leave?.periods?.[index];
            const label = period
              ? `Du ${formatLeaveDay(period.start)}    Au ${formatLeaveDay(period.end)}`
              : "Du                    Au";
            return (
              <Text
                key={`leave-date-${index}`}
                style={{ fontSize: 6.5, color: MUTED, marginBottom: index < 2 ? 2 : 0 }}
              >
                {label}
              </Text>
            );
          })}
        </View>
        <View style={s.signBox}>
          <Text style={{ fontSize: 7, color: MUTED }}>Cachet et signature du Gérant</Text>
        </View>
      </View>

      <Text style={s.legal}>
        Pour vous aider à faire valoir vos droits, conservez ce bulletin de paie sans limitation de durée.
        {data.company.address || data.company.city
          ? ` — ${[data.company.address, data.company.city].filter(Boolean).join(", ")}`
          : ""}
      </Text>
    </Page>
  );
}

export function PayslipDocument({ payslips }: { payslips: PayslipPdfData[] }) {
  return (
    <Document title="Bulletins de paie" author="Nova Paie">
      {payslips.map((p) => (
        <PayslipPage key={p.number} data={p} />
      ))}
    </Document>
  );
}
