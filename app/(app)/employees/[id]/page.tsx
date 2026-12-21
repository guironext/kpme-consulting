import { Fragment } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, Notice, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireSession } from "@/lib/auth/session";
import { maskIban } from "@/lib/crypto";
import { db } from "@/lib/db";
import { formatDate, formatFcfa, formatNumber, periodLabel, toIsoDate } from "@/lib/format";
import { CONTRACT_TYPES, EMPLOYEE_STATUS, GENDER, MARITAL_STATUS, RELATION } from "@/lib/labels";
import { ensureAsciiPayrollItemCodes } from "@/lib/payroll/ascii-item-codes";
import { ensureExceptionalPayrollItems } from "@/lib/payroll/exceptional-items";
import { suggestTaxParts } from "@/lib/payroll/tax-parts";
import { AddRecurringForm } from "@/components/employees/add-recurring-form";
import {
  addAmendment,
  addContract,
  addDependent,
  removeDependent,
  removeRecurring,
  updateContract,
  updateEmployeeLeaveDates,
} from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Fiche salarié" };

function recurringValue(row: {
  amount: { toString(): string } | null;
  quantity: { toString(): string } | null;
  rate: { toString(): string } | null;
  item: { calc: string };
}): string {
  if (row.item.calc === "OVERTIME") return `${formatNumber(row.quantity)} h`;
  if (row.item.calc === "ABSENCE_DAYS") return `${formatNumber(row.quantity)} j`;
  if (row.item.calc === "RATE_OF_BASE") return `${formatNumber(row.rate)} %`;
  return formatFcfa(row.amount, true);
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const has = (p: Parameters<typeof session.permissions.has>[0]) => session.permissions.has(p);
  const canRead = has("employee:read");
  const teamRead = has("employee:read:team");
  if (!canRead && !teamRead) redirect("/forbidden");

  const employee = await db.employee.findFirst({
    where: {
      id,
      organizationId: session.organizationId,
      ...(canRead ? {} : { managerId: session.employeeId ?? "__none__" }),
    },
    include: {
      department: true,
      position: true,
      establishment: true,
      manager: true,
      dependents: { orderBy: { birthDate: "asc" } },
      contracts: {
        orderBy: { startDate: "desc" },
        include: { category: true, position: true, amendments: { orderBy: { effectiveDate: "desc" }, include: { category: true } } },
      },
      recurringElements: { include: { item: true }, orderBy: { startDate: "desc" } },
      payslips: {
        where: { period: { status: { in: ["VALIDATED", "CLOSED"] } } },
        orderBy: { createdAt: "desc" },
        take: 12,
        include: { period: true },
      },
    },
  });
  if (!employee) notFound();

  const employeesBase = pathsFor(session.role).employees;
  const payrollBase = pathsFor(session.role).payroll;
  const canWrite = has("employee:write");
  const canSalary = has("employee:salary");
  if (canWrite) {
    await ensureAsciiPayrollItemCodes(session.organizationId);
    await ensureExceptionalPayrollItems(session.organizationId);
  }
  const [items, categories] = canWrite
    ? await Promise.all([
        db.payrollItem.findMany({
          where: { organizationId: session.organizationId },
          orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
          select: {
            id: true,
            code: true,
            label: true,
            kind: true,
            calc: true,
            taxable: true,
            cnpsSubject: true,
            active: true,
          },
        }),
        db.salaryCategory.findMany({ where: { organizationId: session.organizationId }, orderBy: [{ code: "asc" }, { step: "asc" }] }),
      ])
    : [[], []];

  const dependentChildren = employee.dependents.filter((d) => d.relation === "CHILD" && d.taxDependent).length;
  const children = employee.childrenCount || dependentChildren;
  const suggested = suggestTaxParts(employee.maritalStatus, children);
  const partsMismatch = Number(employee.taxParts) !== suggested;
  const today = new Date();

  return (
    <>
      <PageHeader
        title={`${employee.lastName} ${employee.firstName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            Matricule {employee.matricule}
            <Badge tone={EMPLOYEE_STATUS[employee.status].tone}>{EMPLOYEE_STATUS[employee.status].label}</Badge>
          </span>
        }
        actions={
          canWrite ? (
            <Link href={`${employeesBase}/${employee.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              <Pencil className="size-4" aria-hidden /> Modifier
            </Link>
          ) : null
        }
      />

      {partsMismatch && canWrite ? (
        <Notice tone="warning" title="Nombre de parts à vérifier" className="mb-6">
          {employee.taxParts.toString()} part(s) enregistrée(s) ; la situation familiale ({MARITAL_STATUS[employee.maritalStatus]},{" "}
          {children} enfant(s) à charge) suggère {suggested}. La valeur enregistrée est celle utilisée pour l&apos;ITS.
        </Notice>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Identité" />
          <CardBody>
            <dl className="divide-y divide-border">
              <Row label="Sexe">{employee.gender ? GENDER[employee.gender] : "—"}</Row>
              <Row label="Naissance">{formatDate(employee.birthDate)} {employee.birthPlace ? `· ${employee.birthPlace}` : ""}</Row>
              <Row label="Nationalité">{employee.nationality ?? "—"}</Row>
              <Row label="Situation familiale">{MARITAL_STATUS[employee.maritalStatus]}</Row>
              <Row label="Enfants">{employee.childrenCount}</Row>
              <Row label="Parts (ITS)">{employee.taxParts.toString()}</Row>
              <Row label="N° CNPS">{employee.cnpsNumber ?? "—"}</Row>
              <Row label="E-mail">{employee.email ?? "—"}</Row>
              <Row label="Téléphone">{employee.phone ?? "—"}</Row>
              <Row label="Personne à prévenir">{employee.emergencyContactName ?? "—"}</Row>
              <Row label="Tél. urgence">{employee.emergencyContactPhone ?? "—"}</Row>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Emploi" />
          <CardBody>
            <dl className="divide-y divide-border">
              <Row label="Embauche">{formatDate(employee.hireDate)}</Row>
              <Row label="Ancienneté depuis">{formatDate(employee.seniorityDate ?? employee.hireDate)}</Row>
              <Row label="Sortie">{formatDate(employee.exitDate)}</Row>
              {canWrite ? null : (
                <>
                  <Row label="Date de début de congé">{formatDate(employee.leaveStartDate)}</Row>
                  <Row label="Date de retour de congé">{formatDate(employee.leaveReturnDate)}</Row>
                </>
              )}
              <Row label="Poste">{employee.position?.title ?? "—"}</Row>
              <Row label="Service">{employee.department?.name ?? "—"}</Row>
              <Row label="Établissement">{employee.establishment?.name ?? "—"}</Row>
              <Row label="Responsable">{employee.manager ? `${employee.manager.lastName} ${employee.manager.firstName}` : "—"}</Row>
            </dl>
            {canWrite ? (
              <ActionForm action={updateEmployeeLeaveDates.bind(null, employee.id)} className="mt-4 grid gap-3">
                <Field label="Date de début de congé" name="leaveStartDate">
                  <Input
                    id="leaveStartDate"
                    name="leaveStartDate"
                    type="date"
                    defaultValue={employee.leaveStartDate ? toIsoDate(employee.leaveStartDate) : ""}
                  />
                </Field>
                <Field label="Date de retour de congé" name="leaveReturnDate">
                  <Input
                    id="leaveReturnDate"
                    name="leaveReturnDate"
                    type="date"
                    defaultValue={employee.leaveReturnDate ? toIsoDate(employee.leaveReturnDate) : ""}
                  />
                </Field>
                <div>
                  <SubmitButton size="sm">Enregistrer les dates de congé</SubmitButton>
                </div>
              </ActionForm>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Coordonnées bancaires" />
          <CardBody>
            <dl className="divide-y divide-border">
              <Row label="Banque">{employee.bankName ?? "—"}</Row>
              <Row label="Compte">{canSalary ? maskIban(employee.ibanLast4) : "Masqué"}</Row>
            </dl>
          </CardBody>
        </Card>
      </div>

      {/* Contracts ----------------------------------------------------------- */}
      {canSalary ? (
        <Card className="mt-6">
          <CardHeader
            title="Contrats et salaire"
            description="Le gestionnaire peut modifier un contrat à tout moment, y compris après validation d'une période de paie. Les bulletins déjà validés ne sont pas recalculés automatiquement."
          />
          {employee.contracts.length === 0 ? (
            <EmptyState title="Aucun contrat" description="Sans contrat actif, le salarié sera signalé lors du calcul de la paie." />
          ) : (
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Type</Th><Th>Début</Th><Th>Fin</Th><Th>Poste</Th><Th>Catégorie</Th><Th className="text-right">Salaire de base</Th>
                    {canWrite ? <Th className="w-28 text-right">Action</Th> : null}
                  </tr>
                </thead>
                <tbody>
                  {employee.contracts.map((c) => {
                    const current = c.amendments.find((a) => a.effectiveDate <= today);
                    const active = c.startDate <= today && (!c.endDate || c.endDate >= today);
                    return (
                      <Fragment key={c.id}>
                        <Tr>
                          <Td>
                            <span className="font-medium">{CONTRACT_TYPES[c.type]}</span>{" "}
                            {active ? <Badge tone="success">En cours</Badge> : null}
                          </Td>
                          <Td>{formatDate(c.startDate)}</Td>
                          <Td>{formatDate(c.endDate)}</Td>
                          <Td>{c.position?.title ?? "—"}</Td>
                          <Td>{c.category ? `${c.category.code}${c.category.step}` : "—"}</Td>
                          <Td className="num font-medium">{formatFcfa(current?.baseSalary ?? c.baseSalary, true)}</Td>
                          {canWrite ? (
                            <Td className="text-right">
                              <a
                                href={`#edit-contract-${c.id}`}
                                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                              >
                                <Pencil className="size-3.5" aria-hidden />
                                Modifier
                              </a>
                            </Td>
                          ) : null}
                        </Tr>
                        {c.amendments.map((a) => (
                          <Tr key={a.id} className="bg-muted/30 text-xs text-muted-foreground">
                            <Td colSpan={canWrite ? 6 : 5} className="pl-8">
                              Avenant du {formatDate(a.effectiveDate)}{a.reason ? ` — ${a.reason}` : ""}
                            </Td>
                            <Td className="num">{formatFcfa(a.baseSalary, true)}</Td>
                          </Tr>
                        ))}
                        {canWrite ? (
                          <Tr>
                            <Td colSpan={7} className="bg-[#fafbfa] p-0">
                              <details id={`edit-contract-${c.id}`} className="group border-t border-border">
                                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-primary">
                                  Modifier le contrat {CONTRACT_TYPES[c.type]} du {formatDate(c.startDate)}
                                </summary>
                                <ActionForm
                                  action={updateContract.bind(null, employee.id, c.id)}
                                  className="grid gap-3 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-3"
                                >
                                  {c.positionId ? (
                                    <input type="hidden" name="positionId" value={c.positionId} />
                                  ) : null}
                                  <Field label="Type" name="type">
                                    <Select id={`type-${c.id}`} name="type" defaultValue={c.type}>
                                      {Object.entries(CONTRACT_TYPES).map(([k, l]) => (
                                        <option key={k} value={k}>
                                          {l}
                                        </option>
                                      ))}
                                    </Select>
                                  </Field>
                                  <Field label="Salaire de base (FCFA)" name="baseSalary">
                                    <Input
                                      id={`baseSalary-${c.id}`}
                                      name="baseSalary"
                                      inputMode="numeric"
                                      required
                                      defaultValue={Number(c.baseSalary)}
                                    />
                                  </Field>
                                  <Field label="Début" name="startDate">
                                    <Input
                                      id={`startDate-${c.id}`}
                                      name="startDate"
                                      type="date"
                                      required
                                      defaultValue={toIsoDate(c.startDate)}
                                    />
                                  </Field>
                                  <Field label="Fin (obligatoire pour un CDD)" name="endDate">
                                    <Input
                                      id={`endDate-${c.id}`}
                                      name="endDate"
                                      type="date"
                                      defaultValue={c.endDate ? toIsoDate(c.endDate) : ""}
                                    />
                                  </Field>
                                  <Field label="Fin de période d'essai" name="trialEndDate">
                                    <Input
                                      id={`trialEndDate-${c.id}`}
                                      name="trialEndDate"
                                      type="date"
                                      defaultValue={c.trialEndDate ? toIsoDate(c.trialEndDate) : ""}
                                    />
                                  </Field>
                                  <Field label="Catégorie / échelon" name="categoryId">
                                    <Select
                                      id={`categoryId-${c.id}`}
                                      name="categoryId"
                                      defaultValue={c.categoryId ?? ""}
                                    >
                                      <option value="">—</option>
                                      {categories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                          {cat.code}
                                          {cat.step}
                                        </option>
                                      ))}
                                    </Select>
                                  </Field>
                                  <Field label="Heures hebdomadaires" name="weeklyHours">
                                    <Input
                                      id={`weeklyHours-${c.id}`}
                                      name="weeklyHours"
                                      inputMode="decimal"
                                      defaultValue={Number(c.weeklyHours)}
                                    />
                                  </Field>
                                  <div className="flex items-end sm:col-span-2 lg:col-span-3">
                                    <SubmitButton pendingLabel="Enregistrement…">
                                      Enregistrer les modifications
                                    </SubmitButton>
                                  </div>
                                </ActionForm>
                              </details>
                            </Td>
                          </Tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          )}
          {canWrite ? (
            <div className="grid gap-6 border-t border-border p-5 lg:grid-cols-2">
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">Ajouter un contrat</summary>
                <ActionForm action={addContract.bind(null, employee.id)} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
                  <Field label="Type" name="type">
                    <Select id="type" name="type" defaultValue="CDI">
                      {Object.entries(CONTRACT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </Select>
                  </Field>
                  <Field label="Salaire de base (FCFA)" name="baseSalary" id="baseSalary">
                    <Input id="baseSalary" name="baseSalary" inputMode="numeric" required />
                  </Field>
                  <Field label="Début" name="startDate">
                    <Input id="startDate" name="startDate" type="date" required defaultValue={toIsoDate(employee.hireDate)} />
                  </Field>
                  <Field label="Fin (obligatoire pour un CDD)" name="endDate">
                    <Input id="endDate" name="endDate" type="date" />
                  </Field>
                  <Field label="Fin de période d'essai" name="trialEndDate">
                    <Input id="trialEndDate" name="trialEndDate" type="date" />
                  </Field>
                  <Field label="Catégorie / échelon" name="categoryId">
                    <Select id="categoryId" name="categoryId">
                      <option value="">—</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.code}{c.step}</option>)}
                    </Select>
                  </Field>
                  <Field label="Heures hebdomadaires" name="weeklyHours">
                    <Input id="weeklyHours" name="weeklyHours" inputMode="decimal" defaultValue="40" />
                  </Field>
                  <div className="flex items-end"><SubmitButton pendingLabel="Enregistrement…">Ajouter le contrat</SubmitButton></div>
                </ActionForm>
              </details>

              {employee.contracts.length > 0 ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-primary">Enregistrer un avenant (changement de salaire)</summary>
                  <ActionForm action={addAmendment.bind(null, employee.id)} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
                    <Field label="Contrat" name="contractId">
                      <Select id="contractId" name="contractId" defaultValue={employee.contracts[0]?.id}>
                        {employee.contracts.map((c) => (
                          <option key={c.id} value={c.id}>{CONTRACT_TYPES[c.type]} du {formatDate(c.startDate)}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Nouveau salaire de base (FCFA)" name="baseSalary" id="baseSalary-amend">
                      <Input id="baseSalary-amend" name="baseSalary" inputMode="numeric" required />
                    </Field>
                    <Field label="Date d'effet" name="effectiveDate">
                      <Input id="effectiveDate" name="effectiveDate" type="date" required />
                    </Field>
                    <Field label="Catégorie / échelon" name="categoryId" id="categoryId-amend">
                      <Select id="categoryId-amend" name="categoryId">
                        <option value="">—</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.code}{c.step}</option>)}
                      </Select>
                    </Field>
                    <Field label="Motif" name="reason" className="sm:col-span-2">
                      <Input id="reason" name="reason" placeholder="Promotion, revalorisation…" />
                    </Field>
                    <div><SubmitButton pendingLabel="Enregistrement…">Enregistrer l&apos;avenant</SubmitButton></div>
                  </ActionForm>
                </details>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* Recurring ----------------------------------------------------------- */}
      {canSalary ? (
        <Card className="mt-6">
          <CardHeader
            title="Éléments récurrents"
            description="Appliqués automatiquement chaque mois (transport, logement, retenues…). Une variable du mois remplace la rubrique concernée."
          />
          {employee.recurringElements.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Aucun élément récurrent — ajoutez-en ci-dessous.</p>
          ) : (
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Code</Th>
                    <Th>Rubrique</Th>
                    <Th className="text-right">Valeur</Th>
                    <Th>Depuis</Th>
                    <Th>Jusqu&apos;au</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {employee.recurringElements.map((r) => (
                    <Tr key={r.id}>
                      <Td className="font-mono text-xs">{r.item.code}</Td>
                      <Td>
                        {r.item.label}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {r.item.kind === "GAIN" ? "Gain" : "Retenue"}
                        </span>
                      </Td>
                      <Td className="num">{recurringValue(r)}</Td>
                      <Td>{formatDate(r.startDate)}</Td>
                      <Td>{formatDate(r.endDate)}</Td>
                      <Td className="text-right">
                        {canWrite ? (
                          <form action={removeRecurring.bind(null, employee.id, r.id)}>
                            <Button type="submit" variant="ghost" size="sm" aria-label={`Supprimer ${r.item.label}`}>
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </form>
                        ) : null}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
          {canWrite ? (
            <AddRecurringForm
              employeeId={employee.id}
              items={items.map((i) => ({
                id: i.id,
                code: i.code,
                label: i.label,
                kind: i.kind,
                calc: i.calc,
                taxable: i.taxable,
                cnpsSubject: i.cnpsSubject,
                active: i.active,
              }))}
              takenItemIds={employee.recurringElements
                .filter((r) => !r.endDate || r.endDate >= today)
                .map((r) => r.itemId)}
            />
          ) : null}
        </Card>
      ) : null}

      {/* Dependants ---------------------------------------------------------- */}
      <Card className="mt-6">
        <CardHeader title="Personnes à charge" description="Chaque ayant droit couvert par la CMU majore la part salariale et la part patronale." />
        {employee.dependents.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Aucune personne à charge.</p>
        ) : (
          <TableWrap>
            <Table>
              <thead><tr><Th>Nom</Th><Th>Lien</Th><Th>Naissance</Th><Th>CMU</Th><Th /></tr></thead>
              <tbody>
                {employee.dependents.map((d) => (
                  <Tr key={d.id}>
                    <Td>{d.lastName} {d.firstName}</Td>
                    <Td>{RELATION[d.relation]}</Td>
                    <Td>{formatDate(d.birthDate)}</Td>
                    <Td>{d.cmuCovered ? <Badge tone="primary">Couvert</Badge> : "—"}</Td>
                    <Td className="text-right">
                      {canWrite ? (
                        <form action={removeDependent.bind(null, employee.id, d.id)}>
                          <Button type="submit" variant="ghost" size="sm" aria-label={`Supprimer ${d.firstName} ${d.lastName}`}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </form>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
        {canWrite ? (
          <ActionForm action={addDependent.bind(null, employee.id)} className="grid items-end gap-3 border-t border-border p-5 sm:grid-cols-6" resetOnSuccess>
            <Field label="Nom" name="lastName" id="dep-lastName"><Input id="dep-lastName" name="lastName" required defaultValue={employee.lastName} /></Field>
            <Field label="Prénoms" name="firstName" id="dep-firstName"><Input id="dep-firstName" name="firstName" required /></Field>
            <Field label="Lien" name="relation">
              <Select id="relation" name="relation" defaultValue="CHILD">
                {Object.entries(RELATION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Naissance" name="birthDate" id="dep-birthDate"><Input id="dep-birthDate" name="birthDate" type="date" /></Field>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" name="cmuCovered" className="size-4 accent-primary" /> Couvert CMU
            </label>
            <SubmitButton pendingLabel="Ajout…">Ajouter</SubmitButton>
          </ActionForm>
        ) : null}
      </Card>

      {/* Payslips ------------------------------------------------------------ */}
      {has("payroll:read") ? (
        <Card className="mt-6">
          <CardHeader title="Bulletins" description="Périodes validées ou clôturées." />
          {employee.payslips.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Aucun bulletin validé.</p>
          ) : (
            <TableWrap>
              <Table>
                <thead><tr><Th>Période</Th><Th className="text-right">Brut</Th><Th className="text-right">Net à payer</Th><Th /></tr></thead>
                <tbody>
                  {employee.payslips.map((p) => (
                    <Tr key={p.id}>
                      <Td>{periodLabel(p.period.year, p.period.month)}</Td>
                      <Td className="num">{formatFcfa(p.gross)}</Td>
                      <Td className="num font-medium">{formatFcfa(p.netPay)}</Td>
                      <Td className="text-right">
                        <Link href={`${payrollBase}/${p.periodId}/payslips/${p.id}`} className="text-primary hover:underline">Voir</Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </Card>
      ) : null}
    </>
  );
}
