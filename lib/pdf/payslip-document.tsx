import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDate, formatFcfa, formatNumber, monthName } from "@/lib/format";

export interface PayslipPdfData {
  company: {
    name: string;
    legalName: string | null;
    cnpsNumber: string | null;
    taxId: string | null;
    address: string | null;
    city: string | null;
  };
  period: { year: number; month: number };
  provisional: boolean;
  number: string;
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
}

const GREEN = "#0b6b4f";
const s = StyleSheet.create({
  page: { padding: 28, fontSize: 8.5, fontFamily: "Helvetica", color: "#14201b" },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  company: { fontSize: 11, fontFamily: "Helvetica-Bold", color: GREEN },
  muted: { color: "#5b6b64" },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textAlign: "right" },
  provisional: { color: "#b42318", fontFamily: "Helvetica-Bold", textAlign: "right", marginTop: 2 },
  box: { borderWidth: 0.7, borderColor: "#cdd6d2", borderRadius: 3, padding: 7, marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "33.33%", marginBottom: 3 },
  label: { color: "#5b6b64", fontSize: 7 },
  value: { fontFamily: "Helvetica-Bold" },
  tableHead: { flexDirection: "row", backgroundColor: GREEN, color: "#fff", paddingVertical: 3, paddingHorizontal: 4, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", paddingVertical: 2.5, paddingHorizontal: 4, borderBottomWidth: 0.4, borderBottomColor: "#dde3e0" },
  sectionRow: { backgroundColor: "#eef1ef", paddingVertical: 2, paddingHorizontal: 4, fontFamily: "Helvetica-Bold", fontSize: 7.5 },
  cLabel: { flex: 4 },
  cNum: { flex: 1.3, textAlign: "right" },
  totals: { flexDirection: "row", justifyContent: "flex-end", marginTop: 10 },
  totalBox: { width: "55%", borderWidth: 0.7, borderColor: "#cdd6d2", borderRadius: 3 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, paddingHorizontal: 6 },
  net: { flexDirection: "row", justifyContent: "space-between", backgroundColor: GREEN, color: "#fff", paddingVertical: 6, paddingHorizontal: 6, fontSize: 11, fontFamily: "Helvetica-Bold" },
  employer: { marginTop: 10, fontSize: 7.5, color: "#5b6b64" },
  footer: { position: "absolute", bottom: 16, left: 28, right: 28, fontSize: 7, color: "#5b6b64", textAlign: "center" },
});

const EARNING = "EARNING";
const RETENUE_SECTIONS = ["EMPLOYEE_CONTRIBUTION", "TAX", "DEDUCTION"];

const SECTION_TITLES: Record<string, string> = {
  EARNING: "GAINS",
  EMPLOYEE_CONTRIBUTION: "COTISATIONS SALARIALES",
  TAX: "IMPOT",
  DEDUCTION: "AUTRES RETENUES",
};

function Cell({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={s.cell}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{value || "-"}</Text>
    </View>
  );
}

function PayslipPage({ data }: { data: PayslipPdfData }) {
  const e = data.employee;
  const periodTitle = `${monthName(data.period.month)} ${data.period.year}`;
  const sections = [EARNING, ...RETENUE_SECTIONS];

  return (
    <Page size="A4" style={s.page}>
      <View style={s.header}>
        <View>
          <Text style={s.company}>{data.company.legalName ?? data.company.name}</Text>
          {data.company.address || data.company.city ? (
            <Text style={s.muted}>{[data.company.address, data.company.city].filter(Boolean).join(", ")}</Text>
          ) : null}
          <Text style={s.muted}>
            {data.company.cnpsNumber ? `N° CNPS : ${data.company.cnpsNumber}` : ""}
            {data.company.cnpsNumber && data.company.taxId ? "  |  " : ""}
            {data.company.taxId ? `N° CC : ${data.company.taxId}` : ""}
          </Text>
        </View>
        <View>
          <Text style={s.title}>BULLETIN DE PAIE</Text>
          <Text style={{ textAlign: "right" }}>{periodTitle}</Text>
          <Text style={[s.muted, { textAlign: "right" }]}>{data.number}</Text>
          {data.provisional ? <Text style={s.provisional}>PROVISOIRE - NON VALIDE</Text> : null}
        </View>
      </View>

      <View style={s.box}>
        <View style={s.grid}>
          <Cell label="Salarié" value={`${e.lastName ?? ""} ${e.firstName ?? ""}`.trim()} />
          <Cell label="Matricule" value={e.matricule} />
          <Cell label="N° CNPS" value={e.cnpsNumber} />
          <Cell label="Emploi" value={e.position} />
          <Cell label="Catégorie" value={e.category} />
          <Cell label="Service" value={e.department} />
          <Cell label="Date d'embauche" value={e.hireDate ? formatDate(e.hireDate) : null} />
          <Cell label="Type de contrat" value={e.contractType} />
          <Cell label="Nombre de parts" value={e.taxParts} />
        </View>
      </View>

      <View style={s.tableHead}>
        <Text style={s.cLabel}>Désignation</Text>
        <Text style={s.cNum}>Base</Text>
        <Text style={s.cNum}>Taux</Text>
        <Text style={s.cNum}>Gains</Text>
        <Text style={s.cNum}>Retenues</Text>
      </View>
      {sections.map((section) => {
        const lines = data.lines.filter((l) => l.section === section);
        if (lines.length === 0) return null;
        return (
          <View key={section} wrap={false}>
            <Text style={s.sectionRow}>{SECTION_TITLES[section]}</Text>
            {lines.map((l) => {
              const amount = Number(l.amount);
              const isGain = section === EARNING;
              return (
                <View key={l.code + l.label} style={s.row}>
                  <Text style={s.cLabel}>{l.label}</Text>
                  <Text style={s.cNum}>{l.base ? formatNumber(l.base) : ""}</Text>
                  <Text style={s.cNum}>{l.rate ? formatNumber(l.rate) : ""}</Text>
                  <Text style={s.cNum}>{isGain ? formatFcfa(amount) : ""}</Text>
                  <Text style={s.cNum}>{!isGain ? formatFcfa(amount) : ""}</Text>
                </View>
              );
            })}
          </View>
        );
      })}

      <View style={s.totals} wrap={false}>
        <View style={s.totalBox}>
          <View style={s.totalRow}><Text>Salaire brut</Text><Text>{formatFcfa(data.totals.gross)}</Text></View>
          <View style={s.totalRow}><Text>Cotisations salariales</Text><Text>- {formatFcfa(data.totals.employeeContributions)}</Text></View>
          <View style={s.totalRow}><Text>ITS</Text><Text>- {formatFcfa(data.totals.its)}</Text></View>
          <View style={s.totalRow}><Text>Autres retenues</Text><Text>- {formatFcfa(data.totals.deductions)}</Text></View>
          <View style={s.net}><Text>NET A PAYER (FCFA)</Text><Text>{formatFcfa(data.totals.netPay)}</Text></View>
        </View>
      </View>

      <View style={s.employer} wrap={false}>
        {data.lines
          .filter((l) => l.section === "EMPLOYER_CONTRIBUTION" || l.section === "EMPLOYER_TAX")
          .length > 0 ? (
          <Text>
            Charges patronales : {formatFcfa(data.totals.employerContributions)} FCFA - Taxes patronales :{" "}
            {formatFcfa(data.totals.employerTaxes)} FCFA - Coût total employeur : {formatFcfa(data.totals.employerCost)} FCFA
          </Text>
        ) : null}
        <Text>Net imposable : {formatFcfa(data.totals.netTaxable)} FCFA</Text>
      </View>

      <Text style={s.footer} fixed>
        Bulletin de paie à conserver sans limitation de durée - Montants en francs CFA (FCFA)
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
