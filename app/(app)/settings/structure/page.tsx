import { Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatFcfa } from "@/lib/format";
import { addStructure, deleteStructure } from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Structure" };

type Kind = "establishment" | "department" | "position" | "category";

function Block({
  title,
  kind,
  canWrite,
  items,
  children,
}: {
  title: string;
  kind: Kind;
  canWrite: boolean;
  items: Array<{ id: string; label: string; code?: string; sub?: string }>;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} />
      {items.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Aucun élément.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2 text-sm">
              <span>
                {i.code ? <span className="mr-2 font-mono text-xs text-muted-foreground">{i.code}</span> : null}
                {i.label}
                {i.sub ? <span className="ml-2 text-muted-foreground">{i.sub}</span> : null}
              </span>
              {canWrite ? (
                <form action={deleteStructure.bind(null, kind, i.id)}>
                  <Button type="submit" variant="ghost" size="sm" aria-label={`Supprimer ${i.label}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <CardBody className="border-t border-border">
          <ActionForm action={addStructure} className="flex flex-wrap items-end gap-3" resetOnSuccess>
            <input type="hidden" name="kind" value={kind} />
            {children}
            <SubmitButton pendingLabel="Ajout…">Ajouter</SubmitButton>
          </ActionForm>
        </CardBody>
      ) : null}
    </Card>
  );
}

export default async function StructurePage() {
  const session = await requirePagePermission("settings:read");
  const orgId = session.organizationId;
  const canWrite = session.permissions.has("settings:write");
  const [establishments, departments, positions, categories] = await Promise.all([
    db.establishment.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
    db.department.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
    db.position.findMany({ where: { organizationId: orgId }, orderBy: { title: "asc" } }),
    db.salaryCategory.findMany({ where: { organizationId: orgId }, orderBy: [{ code: "asc" }, { step: "asc" }] }),
  ]);

  return (
    <>
      <PageHeader
        title="Structure"
        description="Établissements, services, postes et grille de catégories de la convention collective."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Block
          title="Établissements"
          kind="establishment"
          canWrite={canWrite}
          items={establishments.map((e) => ({
            id: e.id,
            code: e.code ?? undefined,
            label: e.name,
            sub: e.address ?? undefined,
          }))}
        >
          <Field label="Code" name="code" id="est-code">
            <Input id="est-code" name="code" className="w-28" />
          </Field>
          <Field label="Nom *" name="name" id="est-name">
            <Input id="est-name" name="name" required />
          </Field>
        </Block>
        <Block
          title="Services"
          kind="department"
          canWrite={canWrite}
          items={departments.map((d) => ({ id: d.id, code: d.code ?? undefined, label: d.name }))}
        >
          <Field label="Code" name="code" id="dep-code">
            <Input id="dep-code" name="code" className="w-28" />
          </Field>
          <Field label="Nom *" name="name" id="dep-name">
            <Input id="dep-name" name="name" required />
          </Field>
        </Block>
        <Block
          title="Postes"
          kind="position"
          canWrite={canWrite}
          items={positions.map((p) => ({ id: p.id, code: p.code ?? undefined, label: p.title }))}
        >
          <Field label="Code" name="code" id="pos-code">
            <Input id="pos-code" name="code" className="w-28" />
          </Field>
          <Field label="Intitulé *" name="name" id="pos-name">
            <Input id="pos-name" name="name" required />
          </Field>
        </Block>
        <Block
          title="Catégories et échelons"
          kind="category"
          canWrite={canWrite}
          items={categories.map((c) => ({
            id: c.id,
            code: c.code,
            label: `${c.step ? `échelon ${c.step}` : "—"}${c.label ? ` – ${c.label}` : ""}`,
            sub: c.minimumSalary ? `min. ${formatFcfa(c.minimumSalary)} FCFA` : undefined,
          }))}
        >
          <Field label="Code *" name="code" id="cat-code">
            <Input id="cat-code" name="code" required className="w-24" />
          </Field>
          <Field label="Échelon" name="step" id="cat-step">
            <Input id="cat-step" name="step" className="w-20" />
          </Field>
          <Field label="Salaire minimum" name="minimumSalary" id="cat-min">
            <Input id="cat-min" name="minimumSalary" inputMode="numeric" className="w-32" />
          </Field>
        </Block>
      </div>
    </>
  );
}
