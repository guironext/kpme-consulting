import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDate, formatFcfa, formatNumber } from "@/lib/format";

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
    yearGross: string;
    yearEmployeeCharges: string;
    yearEmployerCharges: string;
    yearNetTaxable: string;
  };
  leave: {
    taken: string;
    remaining: string;
    accrued: string;
  } | null;
}

/** Sage / KPME-like bulletin: black rules, dense grids, dual salarié/patronal columns. */
const BLACK = "#000000";
const GRAY = "#444444";
const RULE = "#000000";
const HAIR = "#888888";
const WASH = "#f2f2f2";

const s = StyleSheet.create({
  page: {
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 22,
    fontSize: 7,
    fontFamily: "Helvetica",
    color: BLACK,
  },
  top: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  brand: { flexDirection: "row", gap: 6, width: "55%" },
  logo: { width: 58, height: 42, objectFit: "contain" },
  companyName: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  companyMeta: { fontSize: 6.5, marginTop: 1, color: GRAY },
  titleWrap: { width: "43%", alignItems: "flex-end" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", letterSpacing: 0.8 },
  periodBlock: { marginTop: 6, alignItems: "flex-end" },
  periodLine: { fontSize: 8, marginTop: 2 },
  provisional: { marginTop: 3, color: "#b00000", fontFamily: "Helvetica-Bold", fontSize: 8 },

  mid: { flexDirection: "row", marginTop: 8, marginBottom: 6, gap: 6 },
  leftInfo: { flex: 1.2 },
  infoLine: { flexDirection: "row", marginBottom: 2.2 },
  infoLabel: { width: 78, fontSize: 6.5, color: GRAY },
  infoValue: { flex: 1, fontSize: 7.5, fontFamily: "Helvetica-Bold" },
  addressBox: {
    width: 195,
    borderWidth: 0.8,
    borderColor: RULE,
    borderStyle: "dashed",
    padding: 6,
    minHeight: 72,
  },
  addressName: { fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  addressLine: { fontSize: 7, marginBottom: 1.5 },

  table: { borderWidth: 0.8, borderColor: RULE },
  dualHead: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: RULE },
  dualPad: { width: "48%" },
  dualSal: {
    width: "28%",
    textAlign: "center",
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    paddingVertical: 2,
    borderLeftWidth: 0.6,
    borderLeftColor: RULE,
    backgroundColor: WASH,
  },
  dualPat: {
    width: "24%",
    textAlign: "center",
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    paddingVertical: 2,
    borderLeftWidth: 0.6,
    borderLeftColor: RULE,
    backgroundColor: WASH,
  },
  thead: { flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: RULE, backgroundColor: WASH },
  th: { fontSize: 5.8, fontFamily: "Helvetica-Bold", paddingVertical: 2.5, paddingHorizontal: 1.5, textAlign: "center" },
  tr: { flexDirection: "row", borderBottomWidth: 0.35, borderBottomColor: HAIR, minHeight: 11 },
  td: { fontSize: 6.6, paddingVertical: 1.5, paddingHorizontal: 1.5 },
  tdCode: { fontSize: 5.2, paddingVertical: 1.5, paddingHorizontal: 1, fontFamily: "Helvetica-Bold" },
  left: { textAlign: "left" },
  right: { textAlign: "right" },
  center: { textAlign: "center" },
  bold: { fontFamily: "Helvetica-Bold" },

  // Column widths — must sum 100% (Code widened for long rubrique codes)
  cCode: { width: "15%", overflow: "hidden" },
  cDes: { width: "19%", overflow: "hidden" },
  cNb: { width: "5%" },
  cBase: { width: "9%" },
  cTauxS: { width: "7%" },
  cGain: { width: "10%" },
  cRetS: { width: "11%" },
  cTauxP: { width: "10%" },
  cRetP: { width: "14%" },

  totalRow: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: RULE, backgroundColor: WASH, minHeight: 12 },
  totalLabel: { width: "48%", fontSize: 7, fontFamily: "Helvetica-Bold", paddingVertical: 2, paddingHorizontal: 3 },

  bottom: { flexDirection: "row", marginTop: 7, gap: 5 },
  cumuls: { flex: 1, borderWidth: 0.8, borderColor: RULE },
  boxHead: {
    backgroundColor: WASH,
    borderBottomWidth: 0.6,
    borderBottomColor: RULE,
    paddingVertical: 2,
    paddingHorizontal: 3,
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
  },
  cumulsBody: { flexDirection: "row" },
  cumulsLab: { width: "40%" },
  cumulsVal: { width: "30%", borderLeftWidth: 0.4, borderLeftColor: HAIR },
  cell: { paddingVertical: 1.8, paddingHorizontal: 3, borderBottomWidth: 0.3, borderBottomColor: HAIR, fontSize: 6.3 },
  netBox: {
    width: 128,
    borderWidth: 1.4,
    borderColor: RULE,
    paddingVertical: 10,
    paddingHorizontal: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  netLabel: { fontSize: 8, fontFamily: "Helvetica-Bold", marginBottom: 5 },
  netValue: { fontSize: 15, fontFamily: "Helvetica-Bold" },

  footRow: { flexDirection: "row", marginTop: 6, gap: 5 },
  leaveBox: { flex: 1.1, borderWidth: 0.8, borderColor: RULE },
  leaveDates: { flex: 0.9, borderWidth: 0.8, borderColor: RULE, padding: 4, minHeight: 48 },
  signBox: { width: 150, borderWidth: 0.8, borderColor: RULE, padding: 4, minHeight: 48 },
  legal: { marginTop: 6, fontSize: 6, color: GRAY, maxWidth: "70%" },
});

function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return formatDate(iso);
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
  if (rem <= 0) return `${years} an${years > 1 ? "s" : ""}`;
  return `${years} an${years > 1 ? "s" : ""} et ${rem} mois`;
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={s.infoLine}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value || "—"}</Text>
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

    // Keep gains separate; merge employee/employer charges that share a code.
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
      };
      map.set(key, row);
      order.push(key);
    } else if (!row.label && l.label) {
      row.label = l.label;
    }

    if (l.base) row.base = formatNumber(l.base);
    if (isGain) {
      row.nombre = "1";
      if (l.rate) row.tauxS = formatNumber(l.rate);
      row.gain = formatFcfa(amount);
    } else if (isEmp) {
      if (l.rate) row.tauxS = formatNumber(l.rate);
      row.retS = formatFcfa(amount);
    } else if (isPat) {
      if (l.rate) row.tauxP = formatNumber(l.rate);
      row.retP = formatFcfa(amount);
      if (!row.label) row.label = l.label;
    }
  }

  return order.map((k) => map.get(k)!);
}

function PayslipPage({ data }: { data: PayslipPdfData }) {
  const e = data.employee;
  const companyTitle = (data.company.legalName || data.company.name).toUpperCase();
  const employeeCharges =
    Number(data.totals.employeeContributions) + Number(data.totals.its) + Number(data.totals.deductions);
  const employerCharges = Number(data.totals.employerContributions) + Number(data.totals.employerTaxes);
  const rows = mergeLines(data.lines);

  return (
    <Page size="A4" style={s.page}>
      {/* Header */}
      <View style={s.top}>
        <View style={s.brand}>
          {data.company.logoDataUrl ? <Image src={data.company.logoDataUrl} style={s.logo} /> : null}
          <View>
            <Text style={s.companyName}>{companyTitle}</Text>
            {data.company.email ? <Text style={s.companyMeta}>E-mail : {data.company.email}</Text> : null}
            {data.company.phone ? <Text style={s.companyMeta}>Tél. : {data.company.phone}</Text> : null}
            <Text style={s.companyMeta}>
              {[
                data.company.cnpsNumber ? `CNPS : ${data.company.cnpsNumber}` : null,
                data.company.taxId ? `CC N° : ${data.company.taxId}` : null,
              ]
                .filter(Boolean)
                .join("   ")}
            </Text>
            {data.company.rccm ? <Text style={s.companyMeta}>RCCM : {data.company.rccm}</Text> : null}
          </View>
        </View>
        <View style={s.titleWrap}>
          <Text style={s.title}>BULLETIN DE PAIE</Text>
          <View style={s.periodBlock}>
            <Text style={s.periodLine}>
              Période du : {shortDate(data.period.start)} au {shortDate(data.period.end)}
            </Text>
            <Text style={s.periodLine}>
              Paiement le : {shortDate(data.period.end)} {data.paymentLabel}
            </Text>
            <Text style={[s.periodLine, { color: GRAY, fontSize: 7 }]}>N° {data.number}</Text>
            {data.provisional ? <Text style={s.provisional}>PROVISOIRE — NON VALIDÉ</Text> : null}
          </View>
        </View>
      </View>

      {/* Identity */}
      <View style={s.mid}>
        <View style={s.leftInfo}>
          <Info label="N° Séc. Soc." value={e.cnpsNumber} />
          <Info label="Matricule" value={e.matricule} />
          <Info label="Ancienneté" value={seniority(e.hireDate, data.period.end)} />
          <Info label="Emploi" value={e.position} />
          <Info label="Qualification" value={e.category} />
          <Info label="Département" value={e.department} />
          <Info label="Catégorie" value={e.category} />
          <Info label="Contrat" value={e.contractType} />
          <Info label="Parts" value={e.taxParts} />
          <Info label="Entrée" value={e.hireDate ? shortDate(e.hireDate) : null} />
          <Info label="Établissement" value={e.establishment} />
        </View>
        <View style={s.addressBox}>
          <Text style={s.addressName}>{`${e.lastName ?? ""} ${e.firstName ?? ""}`.trim() || "—"}</Text>
          {e.matricule ? <Text style={s.addressLine}>Matricule : {e.matricule}</Text> : null}
          {e.phone ? <Text style={s.addressLine}>Tél. : {e.phone}</Text> : null}
          {e.email ? <Text style={s.addressLine}>{e.email}</Text> : null}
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
            <Text style={s.th}>Code</Text>
          </View>
          <View style={s.cDes}>
            <Text style={[s.th, s.left]}>Désignation</Text>
          </View>
          <View style={s.cNb}>
            <Text style={s.th}>Nombre</Text>
          </View>
          <View style={s.cBase}>
            <Text style={s.th}>Base</Text>
          </View>
          <View style={s.cTauxS}>
            <Text style={s.th}>Taux</Text>
          </View>
          <View style={s.cGain}>
            <Text style={s.th}>Gain</Text>
          </View>
          <View style={s.cRetS}>
            <Text style={s.th}>Retenue</Text>
          </View>
          <View style={s.cTauxP}>
            <Text style={s.th}>Taux</Text>
          </View>
          <View style={s.cRetP}>
            <Text style={s.th}>Retenue</Text>
          </View>
        </View>

        {rows.map((r) => (
          <View key={r.key} style={s.tr} wrap={false}>
            <View style={s.cCode}>
              <Text style={[s.tdCode, s.left]}>{r.code}</Text>
            </View>
            <View style={s.cDes}>
              <Text style={[s.td, s.left]}>{r.label}</Text>
            </View>
            <View style={s.cNb}>
              <Text style={[s.td, s.right]}>{r.nombre}</Text>
            </View>
            <View style={s.cBase}>
              <Text style={[s.td, s.right]}>{r.base}</Text>
            </View>
            <View style={s.cTauxS}>
              <Text style={[s.td, s.right]}>{r.tauxS}</Text>
            </View>
            <View style={s.cGain}>
              <Text style={[s.td, s.right]}>{r.gain}</Text>
            </View>
            <View style={s.cRetS}>
              <Text style={[s.td, s.right]}>{r.retS}</Text>
            </View>
            <View style={s.cTauxP}>
              <Text style={[s.td, s.right]}>{r.tauxP}</Text>
            </View>
            <View style={s.cRetP}>
              <Text style={[s.td, s.right]}>{r.retP}</Text>
            </View>
          </View>
        ))}

        <View style={s.totalRow} wrap={false}>
          <Text style={s.totalLabel}>Total Brut</Text>
          <Text style={[s.td, s.cTauxS]} />
          <Text style={[s.td, s.cGain, s.right, s.bold]}>{formatFcfa(data.totals.gross)}</Text>
          <Text style={[s.td, s.cRetS]} />
          <Text style={[s.td, s.cTauxP]} />
          <Text style={[s.td, s.cRetP]} />
        </View>
        <View style={[s.totalRow, { borderBottomWidth: 0 }]} wrap={false}>
          <Text style={s.totalLabel}>Total Cotisations</Text>
          <Text style={[s.td, s.cTauxS]} />
          <Text style={[s.td, s.cGain]} />
          <Text style={[s.td, s.cRetS, s.right, s.bold]}>{formatFcfa(employeeCharges)}</Text>
          <Text style={[s.td, s.cTauxP]} />
          <Text style={[s.td, s.cRetP, s.right, s.bold]}>{formatFcfa(employerCharges)}</Text>
        </View>
      </View>

      {/* Cumuls + Net */}
      <View style={s.bottom} wrap={false}>
        <View style={s.cumuls}>
          <Text style={s.boxHead}>Cumuls</Text>
          <View style={s.cumulsBody}>
            <View style={s.cumulsLab}>
              <Text style={[s.cell, s.bold]}> </Text>
              <Text style={s.cell}>Salaire brut</Text>
              <Text style={s.cell}>Charges salariales</Text>
              <Text style={s.cell}>Charges patronales</Text>
              <Text style={s.cell}>Net imposable</Text>
            </View>
            <View style={s.cumulsVal}>
              <Text style={[s.cell, s.bold, s.center]}>Période</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.periodGross)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.periodEmployeeCharges)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.periodEmployerCharges)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.periodNetTaxable)}</Text>
            </View>
            <View style={s.cumulsVal}>
              <Text style={[s.cell, s.bold, s.center]}>Année</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.yearGross)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.yearEmployeeCharges)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.yearEmployerCharges)}</Text>
              <Text style={[s.cell, s.right]}>{formatFcfa(data.cumuls.yearNetTaxable)}</Text>
            </View>
          </View>
        </View>
        <View style={s.netBox}>
          <Text style={s.netLabel}>Net à payer</Text>
          <Text style={s.netValue}>{formatFcfa(data.totals.netPay)}</Text>
        </View>
      </View>

      {/* Leave + signature */}
      <View style={s.footRow} wrap={false}>
        <View style={s.leaveBox}>
          <Text style={s.boxHead}>Compteurs</Text>
          <View style={s.cumulsBody}>
            <View style={{ width: "34%" }}>
              <Text style={[s.cell, s.bold]}> </Text>
              <Text style={s.cell}>Congés</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.4, borderLeftColor: HAIR }}>
              <Text style={[s.cell, s.bold, s.center]}>Pris</Text>
              <Text style={[s.cell, s.center]}>{data.leave?.taken ?? "—"}</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.4, borderLeftColor: HAIR }}>
              <Text style={[s.cell, s.bold, s.center]}>Restant</Text>
              <Text style={[s.cell, s.center]}>{data.leave?.remaining ?? "—"}</Text>
            </View>
            <View style={{ width: "22%", borderLeftWidth: 0.4, borderLeftColor: HAIR }}>
              <Text style={[s.cell, s.bold, s.center]}>Acquis</Text>
              <Text style={[s.cell, s.center]}>{data.leave?.accrued ?? "—"}</Text>
            </View>
          </View>
        </View>
        <View style={s.leaveDates}>
          <Text style={{ fontSize: 6.5, color: GRAY, marginBottom: 4 }}>Dates de congés</Text>
        </View>
        <View style={s.signBox}>
          <Text style={{ fontSize: 6.5, color: GRAY }}>Cachet et signature du Gérant</Text>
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
