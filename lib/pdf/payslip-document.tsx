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
    amount: string;
    note: string | null;
  }>;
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
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    fontSize: 7.5,
    fontFamily: "ArialNarrow",
    color: BLACK,
  },

  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2 },
  brand: { flexDirection: "row", gap: 8, width: "54%" },
  logo: { width: 70, height: 48, objectFit: "contain" },
  companyName: { fontSize: 11, fontFamily: "ArialNarrow", fontWeight: "bold", letterSpacing: 0.2 },
  companyMeta: { fontSize: 7, marginTop: 1.5, color: GRAY },
  titleWrap: { width: "44%", alignItems: "flex-end" },
  title: { fontSize: 20, fontFamily: "ArialNarrow", fontWeight: "bold", letterSpacing: 1.2 },
  periodLine: { fontSize: 8.5, marginTop: 4, textAlign: "right" },
  provisional: { marginTop: 3, color: "#b00000", fontFamily: "ArialNarrow", fontWeight: "bold", fontSize: 8 },

  hair: { borderBottomWidth: 0.6, borderBottomColor: BLUE, borderBottomStyle: "dotted", marginVertical: 4 },

  mid: { flexDirection: "row", marginTop: 2, marginBottom: 6, gap: 10 },
  leftInfo: { flex: 1.15 },
  conv: { fontSize: 7.5, marginBottom: 4, color: MUTED },
  infoGrid: { flexDirection: "row", gap: 6 },
  infoCol: { flex: 1 },
  infoLine: { flexDirection: "row", marginBottom: 2.4 },
  infoLabel: { width: 72, fontSize: 7, color: MUTED },
  infoValue: { flex: 1, fontSize: 7.5, fontFamily: "ArialNarrow", fontWeight: "bold" },
  addressBox: {
    width: 200,
    borderWidth: 1,
    borderColor: BLUE,
    borderStyle: "dotted",
    backgroundColor: BLUE_SOFT,
    paddingVertical: 7,
    paddingHorizontal: 8,
    minHeight: 78,
  },
  addressName: { fontSize: 9.5, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 4 },
  addressLine: { fontSize: 7.5, marginBottom: 2 },

  table: { borderWidth: 0.7, borderColor: RULE },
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
    fontSize: 6.5,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2.5,
    paddingHorizontal: 2,
    textAlign: "center",
  },
  tr: { flexDirection: "row", minHeight: 11 },
  td: { fontSize: 7, paddingVertical: 1.4, paddingHorizontal: 2 },
  tdCode: { fontSize: 7, paddingVertical: 1.4, paddingHorizontal: 2, fontFamily: "ArialNarrow", fontWeight: "bold" },
  vRule: { borderLeftWidth: 0.4, borderLeftColor: COL },
  left: { textAlign: "left" },
  right: { textAlign: "right" },
  center: { textAlign: "center" },
  bold: { fontFamily: "ArialNarrow", fontWeight: "bold" },

  cCode: { width: "6%" },
  cDes: { width: "23%" },
  cNb: { width: "6%" },
  cBase: { width: "12%" },
  cTauxS: { width: "8%" },
  cGain: { width: "11%" },
  cRetS: { width: "9%" },
  cTauxP: { width: "10%" },
  cRetP: { width: "15%" },

  totalRow: {
    flexDirection: "row",
    borderTopWidth: 0.7,
    borderTopColor: RULE,
    borderBottomWidth: 0.7,
    borderBottomColor: RULE,
    minHeight: 13,
    alignItems: "center",
  },
  totalLabel: {
    width: "47%",
    fontSize: 8,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  totalBox: {
    borderWidth: 0.9,
    borderColor: RULE,
    paddingVertical: 1,
    paddingHorizontal: 3,
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    fontSize: 8,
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
  cumLab: { width: "12%", paddingVertical: 2, paddingHorizontal: 3, fontSize: 6.5, fontFamily: "ArialNarrow", fontWeight: "bold" },
  cumCell: { width: "12.57%", paddingVertical: 2, paddingHorizontal: 2, fontSize: 6.3, textAlign: "right", borderLeftWidth: 0.35, borderLeftColor: COL },
  cumHeadCell: {
    width: "12.57%",
    paddingVertical: 2,
    paddingHorizontal: 1,
    fontSize: 5.6,
    textAlign: "center",
    fontFamily: "ArialNarrow",
    fontWeight: "bold",
    borderLeftWidth: 0.35,
    borderLeftColor: COL,
  },
  netBox: {
    width: 118,
    borderWidth: 1.6,
    borderColor: RULE,
    paddingVertical: 12,
    paddingHorizontal: 6,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: BLUE_SOFT,
  },
  netLabel: { fontSize: 9, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 6, letterSpacing: 0.4 },
  netValue: { fontSize: 14, fontFamily: "ArialNarrow", fontWeight: "bold" },

  footRow: { flexDirection: "row", marginTop: 6, gap: 5 },
  leaveBox: { flex: 1.15, borderWidth: 0.7, borderColor: RULE },
  leaveDates: { flex: 0.95, borderWidth: 0.7, borderColor: RULE, padding: 4, minHeight: 52 },
  signBox: { width: 145, borderWidth: 0.7, borderColor: RULE, padding: 4, minHeight: 52 },
  leaveCell: { paddingVertical: 1.8, paddingHorizontal: 3, borderBottomWidth: 0.3, borderBottomColor: COL, fontSize: 6.5 },
  legal: { marginTop: 7, fontSize: 6.2, color: MUTED, maxWidth: "78%" },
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

/** Sage-style amount: no thousands separator. */
function amt(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return String(Math.round(n));
}

function baseFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(3).replace(".", ",");
}

function rateFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(4).replace(".", ",");
}

function hoursFmt(value: string | null | undefined): string {
  if (!value) return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(2).replace(".", ",");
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

function mergeLines(lines: PayslipPdfData["lines"]): MergedRow[] {
  const order: string[] = [];
  const map = new Map<string, MergedRow>();

  for (const l of lines) {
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

    if (l.base) row.base = baseFmt(l.base);
    if (isGain) {
      if (l.rate) row.tauxS = rateFmt(l.rate);
      row.gain = amt(Math.abs(amount));
    } else if (isEmp) {
      row.kind = "charge";
      if (l.rate) row.tauxS = rateFmt(l.rate);
      if (amount < 0) {
        row.gain = amt(Math.abs(amount));
        row.retS = "";
      } else {
        row.retS = amt(amount);
      }
    } else if (isPat) {
      row.kind = "charge";
      if (l.rate) row.tauxP = rateFmt(l.rate);
      row.retP = amt(amount);
      if (!row.label) row.label = l.label;
    }
  }

  return order.map((k) => map.get(k)!);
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
  const employeeCharges =
    Number(data.totals.employeeContributions) + Number(data.totals.its) + Number(data.totals.deductions);
  const employerCharges = Number(data.totals.employerContributions) + Number(data.totals.employerTaxes);
  const rows = mergeLines(data.lines);
  const category = e.category || "";
  const horaire = e.monthlyHours || "173,33";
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
    amt(data.cumuls.periodGross),
    amt(data.cumuls.periodEmployeeCharges),
    amt(data.cumuls.periodEmployerCharges),
    amt(data.cumuls.periodBenefitsInKind),
    amt(data.cumuls.periodNetTaxable),
    hoursFmt(data.cumuls.periodHours) || data.cumuls.periodHours,
    hoursFmt(data.cumuls.periodOvertimeHours) || data.cumuls.periodOvertimeHours || "0",
  ];
  const yearVals = [
    amt(data.cumuls.yearGross),
    amt(data.cumuls.yearEmployeeCharges),
    amt(data.cumuls.yearEmployerCharges),
    amt(data.cumuls.yearBenefitsInKind),
    amt(data.cumuls.yearNetTaxable),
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
          <Text style={s.title}>BULLETIN  DE  PAIE</Text>
          <Text style={s.periodLine}>
            Période du {shortDate(data.period.start)} au {shortDate(data.period.end)}
          </Text>
          <Text style={s.periodLine}>
            Paiement le {shortDate(data.period.end)} {data.paymentLabel}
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
              <Info label="Parts" value={e.taxParts} />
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
          const headBrut = head.reduce((sum, r) => sum + (Number(r.gain) || 0), 0);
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
              <View style={s.totalRow} wrap={false}>
                <Text style={s.totalLabel}>Total Brut</Text>
                <View style={{ width: "8%" }} />
                <View style={{ width: "11%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{amt(headBrut || data.totals.gross)}</Text>
                </View>
                <View style={{ width: "9%" }} />
                <View style={{ width: "10%" }} />
                <View style={{ width: "15%" }} />
              </View>
              {mid.map(renderRow)}
              <View style={[s.totalRow, { borderTopWidth: 0.7 }]} wrap={false}>
                <Text style={s.totalLabel}>Total Cotisations</Text>
                <View style={{ width: "8%" }} />
                <View style={{ width: "11%" }} />
                <View style={{ width: "9%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{amt(employeeCharges)}</Text>
                </View>
                <View style={{ width: "10%" }} />
                <View style={{ width: "15%", paddingHorizontal: 2 }}>
                  <Text style={s.totalBox}>{amt(employerCharges)}</Text>
                </View>
              </View>
              {tail.map(renderRow)}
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
          <Text style={s.netValue}>{amt(data.totals.netPay)}</Text>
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
              <Text style={[s.leaveCell, s.center]}>{hoursFmt(data.leave?.taken) || data.leave?.taken || "0,00"}</Text>
              <Text style={[s.leaveCell, s.center]}>0,00</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.35, borderLeftColor: COL }}>
              <Text style={[s.leaveCell, s.bold, s.center]}>Restant</Text>
              <Text style={[s.leaveCell, s.center]}>
                {hoursFmt(data.leave?.remaining) || data.leave?.remaining || "0,00"}
              </Text>
              <Text style={[s.leaveCell, s.center]}>0,00</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.35, borderLeftColor: COL }}>
              <Text style={[s.leaveCell, s.bold, s.center]}>Acquis</Text>
              <Text style={[s.leaveCell, s.center]}>
                {hoursFmt(data.leave?.accrued) || data.leave?.accrued || "0,00"}
              </Text>
              <Text style={[s.leaveCell, s.center]}>0,00</Text>
            </View>
          </View>
        </View>
        <View style={s.leaveDates}>
          <Text style={{ fontSize: 7, fontFamily: "ArialNarrow", fontWeight: "bold", marginBottom: 4 }}>
            Dates de congés
          </Text>
          <Text style={{ fontSize: 6.5, color: MUTED, marginBottom: 2 }}>Du                    Au</Text>
          <Text style={{ fontSize: 6.5, color: MUTED, marginBottom: 2 }}>Du                    Au</Text>
          <Text style={{ fontSize: 6.5, color: MUTED }}>Du                    Au</Text>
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
