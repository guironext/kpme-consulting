import { Download } from "lucide-react";
import { ImportForm } from "@/components/employees/import-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/session";
import { IMPORT_COLUMNS } from "@/lib/employees/import";
import { importEmployees } from "./actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Importer des salariés" };

export default async function ImportPage() {
  await requirePagePermission("employee:import");
  return (
    <>
      <PageHeader
        title="Importer des salariés"
        description="Reprise de données depuis un fichier CSV, Excel (.xlsx) ou PDF. Un PDF peut présenter les colonnes sur plusieurs pages, une ligne par salarié. L'import est tout ou rien : une seule erreur bloque tout, avec le détail ligne par ligne."
        actions={
          <a href="/api/employees/template" className={buttonVariants({ variant: "outline" })}>
            <Download className="size-4" aria-hidden /> Modèle CSV
          </a>
        }
      />
      <Card>
        <CardHeader title="Fichier" description="Commencez par « Vérifier le fichier » : rien n'est écrit tant que vous ne cliquez pas sur « Importer »." />
        <CardBody>
          <ImportForm action={importEmployees} />
        </CardBody>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Colonnes attendues" description="Pour un CSV ou un Excel, l'ordre n'a pas d'importance ; accents et majuscules sont ignorés. Un PDF peut reprendre ces informations page par page. Dates : AAAA-MM-JJ, JJ/MM/AAAA, ou M/J/AAAA lorsque le jour dépasse 12." />
        <TableWrap>
          <Table>
            <thead><tr><Th>Colonne</Th><Th>Obligatoire</Th><Th>Exemple</Th></tr></thead>
            <tbody>
              {IMPORT_COLUMNS.map((c) => (
                <Tr key={c.key}>
                  <Td className="font-mono text-xs">{c.label}</Td>
                  <Td>{c.required ? "Oui" : "Non"}</Td>
                  <Td className="text-muted-foreground">{c.example || "—"}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </Card>
    </>
  );
}
