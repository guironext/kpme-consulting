import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Journal d'audit" };

const PAGE_SIZE = 50;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; q?: string; page?: string }>;
}) {
  const session = await requirePagePermission("audit:read");
  const { entity, q, page: pageParam } = await searchParams;
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);

  const where = {
    organizationId: session.organizationId,
    ...(entity ? { entity } : {}),
    ...(q
      ? {
          OR: [
            { summary: { contains: q, mode: "insensitive" as const } },
            { actorName: { contains: q, mode: "insensitive" as const } },
            { entityId: q },
          ],
        }
      : {}),
  };

  const [entries, total, entities] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({ where: { organizationId: session.organizationId }, distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => {
    const sp = new URLSearchParams();
    if (entity) sp.set("entity", entity);
    if (q) sp.set("q", q);
    sp.set("page", String(p));
    return `/audit?${sp}`;
  };

  return (
    <>
      <PageHeader title="Journal d'audit" description="Toutes les modifications sensibles, horodatées et non modifiables (protégées par la base de données)." />
      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <Input name="q" defaultValue={q} placeholder="Rechercher (utilisateur, résumé, identifiant)…" className="w-72" aria-label="Rechercher" />
        <Select name="entity" defaultValue={entity ?? ""} className="w-48" aria-label="Type d'objet">
          <option value="">Tous les objets</option>
          {entities.map((e) => <option key={e.entity} value={e.entity}>{e.entity}</option>)}
        </Select>
        <Button type="submit" variant="outline">Filtrer</Button>
      </form>

      {entries.length === 0 ? (
        <EmptyState title="Aucune entrée" description="Aucune écriture ne correspond à ces filtres." />
      ) : (
        <Card>
          <TableWrap>
            <Table>
              <thead><tr><Th>Date</Th><Th>Utilisateur</Th><Th>Action</Th><Th>Objet</Th><Th>Détail</Th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <Tr key={e.id} className="align-top">
                    <Td className="whitespace-nowrap">{formatDateTime(e.createdAt)}</Td>
                    <Td>{e.actorName ?? e.actorId}</Td>
                    <Td className="font-mono text-xs">{e.action}</Td>
                    <Td>{e.entity}{e.entityId ? <span className="block font-mono text-[11px] text-muted-foreground">{e.entityId}</span> : null}</Td>
                    <Td>
                      {e.summary ? <p>{e.summary}</p> : null}
                      {e.before || e.after ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-primary">Avant / après</summary>
                          <div className="mt-2 grid gap-2 md:grid-cols-2">
                            <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify(e.before, null, 2) ?? "—"}</pre>
                            <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify(e.after, null, 2) ?? "—"}</pre>
                          </div>
                        </details>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Card>
      )}

      {pages > 1 ? (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground">Page {page} sur {pages} · {total} entrée(s)</span>
          <span className="flex gap-2">
            {page > 1 ? <Link href={link(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Précédent</Link> : null}
            {page < pages ? <Link href={link(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Suivant</Link> : null}
          </span>
        </nav>
      ) : null}
    </>
  );
}
