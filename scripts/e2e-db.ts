/**
 * Integration test of the payroll service against a REAL PostgreSQL database.
 * Run on a throwaway database only (the audit log is append-only, so test data stays):
 *
 *   createdb nova_paie_test
 *   DATABASE_URL=postgresql://localhost:5432/nova_paie_test npx prisma migrate deploy
 *   DATABASE_URL=postgresql://localhost:5432/nova_paie_test npm run test:e2e
 */
import assert from "node:assert/strict";
import { db } from "@/lib/db";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/lib/invitations/service";
import { bootstrapOrganization } from "@/lib/org/bootstrap";
import { calculatePeriod } from "@/lib/payroll/service";

if (!process.env.DATABASE_URL?.includes("_test")) {
  throw new Error("Refus de s'exécuter : DATABASE_URL doit pointer vers une base *_test.");
}

const run = Date.now().toString(36);
const session = { organizationId: "", userId: "user_e2e", displayName: "E2E" };

async function expectDbError(label: string, fn: () => Promise<unknown>, pattern: RegExp) {
  try {
    await fn();
  } catch (error) {
    assert.match(String(error instanceof Error ? error.message : error), pattern, label);
    console.log(`  ✓ ${label}`);
    return;
  }
  assert.fail(`${label}: aucune erreur levée`);
}

async function main() {
  console.log("→ Organisation + paramètres par défaut");
  const org = await db.organization.create({
    data: { clerkOrgId: `org_e2e_${run}`, name: "Société E2E" },
  });
  session.organizationId = org.id;
  await bootstrapOrganization(org.id);
  assert.ok((await db.legalRule.count({ where: { organizationId: org.id } })) > 15);
  assert.equal(await db.incomeTaxBracket.count({ where: { organizationId: org.id } }), 6);

  console.log("→ Salariés, contrats, éléments");
  const transport = await db.payrollItem.findFirstOrThrow({
    where: { organizationId: org.id, code: "PRIME_TRANSPORT" },
  });
  const hs50 = await db.payrollItem.findFirstOrThrow({
    where: { organizationId: org.id, code: "HS_50" },
  });

  const alice = await db.employee.create({
    data: {
      organizationId: org.id,
      matricule: "E001",
      firstName: "Aya",
      lastName: "Kouassi",
      hireDate: new Date("2023-01-01"),
      taxParts: "1",
      contracts: {
        create: { organizationId: org.id, type: "CDI", startDate: new Date("2023-01-01"), baseSalary: "300000" },
      },
      recurringElements: {
        create: { organizationId: org.id, itemId: transport.id, amount: "25000", startDate: new Date("2023-01-01") },
      },
    },
  });
  await db.employee.create({
    data: {
      organizationId: org.id,
      matricule: "E002",
      firstName: "Yao",
      lastName: "Konan",
      hireDate: new Date("2020-01-15"),
      taxParts: "3",
      dependents: {
        create: [
          { organizationId: org.id, firstName: "A", lastName: "K", relation: "CHILD", cmuCovered: true },
          { organizationId: org.id, firstName: "B", lastName: "K", relation: "CHILD", cmuCovered: true },
        ],
      },
      contracts: {
        create: { organizationId: org.id, type: "CDI", startDate: new Date("2020-01-15"), baseSalary: "1000000" },
      },
    },
  });
  // Active employee without any contract → blocking alert.
  await db.employee.create({
    data: { organizationId: org.id, matricule: "E003", firstName: "Sans", lastName: "Contrat", hireDate: new Date("2026-01-01") },
  });

  const period = await db.payrollPeriod.create({
    data: { organizationId: org.id, year: 2026, month: 12 },
  });
  await db.payrollVariable.create({
    data: { organizationId: org.id, periodId: period.id, employeeId: alice.id, itemId: hs50.id, quantity: "0" },
  });

  console.log("→ Calcul");
  const summary = await calculatePeriod(session, period.id);
  assert.equal(summary.calculated, 2);
  assert.equal(summary.errors, 1, "le salarié sans contrat doit lever une alerte bloquante");

  const slipA = await db.payslip.findFirstOrThrow({
    where: { periodId: period.id, employeeId: alice.id },
    include: { lines: true },
  });
  assert.equal(slipA.gross.toString(), "334000");
  assert.equal(slipA.netPay.toString(), "286121"); // même cas de référence que le moteur
  assert.equal(slipA.lines.find((l) => l.code === "ITS")?.amount.toString(), "27912");
  console.log("  ✓ bulletin de référence A = 286 121 FCFA net");

  const slipB = await db.payslip.findFirstOrThrow({ where: { periodId: period.id, employee: { matricule: "E002" } } });
  assert.equal(slipB.netPay.toString(), "857200");
  console.log("  ✓ bulletin de référence B = 857 200 FCFA net");

  console.log("→ Recalcul idempotent");
  await calculatePeriod(session, period.id);
  assert.equal(await db.payslip.count({ where: { periodId: period.id } }), 2);
  console.log("  ✓ pas de doublons");

  console.log("→ Verrous base de données");
  // A recalculation recreates the payslips: reload the current one.
  const lockedSlip = await db.payslip.findFirstOrThrow({
    where: { periodId: period.id, employeeId: alice.id },
  });
  await db.payrollPeriod.update({ where: { id: period.id }, data: { status: "CLOSED", closedAt: new Date() } });
  await expectDbError(
    "recalcul d'une période clôturée refusé (service)",
    () => calculatePeriod(session, period.id),
    /clôturée/,
  );
  await expectDbError(
    "modification d'un bulletin clôturé refusée (trigger)",
    () => db.payslip.update({ where: { id: lockedSlip.id }, data: { netPay: "1" } }),
    /closed/,
  );
  await expectDbError(
    "suppression d'une ligne clôturée refusée (trigger)",
    () => db.payslipLine.deleteMany({ where: { payslipId: lockedSlip.id } }),
    /closed/,
  );
  await expectDbError(
    "ajout d'une variable sur période clôturée refusé (trigger)",
    () => db.payrollVariable.create({ data: { organizationId: org.id, periodId: period.id, employeeId: alice.id, itemId: transport.id, amount: "1" } }),
    /closed/,
  );
  await expectDbError(
    "réouverture d'une période clôturée refusée (trigger)",
    () => db.payrollPeriod.update({ where: { id: period.id }, data: { status: "OPEN" } }),
    /closed/,
  );

  const entry = await db.auditLog.findFirstOrThrow({ where: { organizationId: org.id } });
  await expectDbError(
    "journal d'audit : UPDATE refusé",
    () => db.auditLog.update({ where: { id: entry.id }, data: { summary: "falsifié" } }),
    /append-only/,
  );
  await expectDbError(
    "journal d'audit : DELETE refusé",
    () => db.auditLog.delete({ where: { id: entry.id } }),
    /append-only/,
  );

  console.log("→ Performance : 500 bulletins");
  const perfPeriod = await db.payrollPeriod.create({ data: { organizationId: org.id, year: 2026, month: 11 } });
  const rows = Array.from({ length: 500 }, (_, i) => ({
    id: `perf_${run}_${i}`,
    organizationId: org.id,
    matricule: `P${String(i).padStart(4, "0")}`,
    firstName: `Prénom${i}`,
    lastName: `Nom${i}`,
    hireDate: new Date("2019-03-01"),
    taxParts: "2",
  }));
  await db.employee.createMany({ data: rows });
  await db.contract.createMany({
    data: rows.map((r, i) => ({
      organizationId: org.id,
      employeeId: r.id,
      type: "CDI" as const,
      startDate: new Date("2019-03-01"),
      baseSalary: String(150_000 + i * 2_000),
    })),
  });
  const t0 = Date.now();
  const perf = await calculatePeriod(session, perfPeriod.id);
  const elapsed = Date.now() - t0;
  assert.ok(perf.calculated >= 500);
  assert.ok(elapsed < 120_000, `calcul trop lent : ${elapsed} ms`);
  console.log(`  ✓ ${perf.calculated} bulletins en ${elapsed} ms (objectif < 120 000 ms)`);

  console.log("→ Intégration : invitations administrateur");
  const inviteEmail = `yao.${run}@example.com`;
  const invite = await createInvitation({
    organizationId: org.id,
    organizationName: org.name,
    actorUserId: session.userId,
    actorDisplayName: session.displayName,
    email: inviteEmail,
    role: "PAYROLL_MANAGER",
  });
  assert.equal(invite.status, "PENDING");
  assert.equal(invite.role, "PAYROLL_MANAGER");
  console.log("  ✓ invitation créée avec rôle Gestionnaire de paie");

  const renewed = await createInvitation({
    organizationId: org.id,
    organizationName: org.name,
    actorUserId: session.userId,
    actorDisplayName: session.displayName,
    email: `  ${inviteEmail.toUpperCase()}  `,
    role: "HR_MANAGER",
  });
  assert.equal(renewed.id, invite.id);
  assert.equal(renewed.role, "HR_MANAGER");
  assert.notEqual(renewed.token, invite.token);
  console.log("  ✓ renvoi d'invitation : même ligne, nouveau jeton et rôle mis à jour");

  await expectDbError(
    "mauvais e-mail refusé à l'acceptation",
    () =>
      acceptInvitation({
        clerkUserId: `user_onb_${run}_wrong`,
        email: "autre@example.com",
        displayName: "Autre",
        invitationId: renewed.id,
      }),
    /destinée/,
  );

  const accepted = await acceptInvitation({
    clerkUserId: `user_onb_${run}_joiner`,
    email: inviteEmail,
    displayName: "Yao Collègue",
    invitationId: renewed.id,
  });
  assert.equal(accepted.role, "HR_MANAGER");
  const member = await db.membership.findUniqueOrThrow({ where: { id: accepted.membershipId } });
  assert.equal(member.status, "ACTIVE");
  assert.equal(member.role, "HR_MANAGER");
  assert.equal((await db.invitation.findUniqueOrThrow({ where: { id: renewed.id } })).status, "ACCEPTED");
  console.log("  ✓ acceptation : membership ACTIVE avec le rôle de l'invitation");

  await expectDbError(
    "double acceptation refusée",
    () =>
      acceptInvitation({
        clerkUserId: `user_onb_${run}_joiner`,
        email: inviteEmail,
        displayName: "Yao",
        invitationId: renewed.id,
      }),
    /déjà/,
  );

  const second = await createInvitation({
    organizationId: org.id,
    organizationName: org.name,
    actorUserId: session.userId,
    actorDisplayName: session.displayName,
    email: `manager.${run}@example.com`,
    role: "MANAGER",
  });
  await revokeInvitation(org.id, second.id, { userId: session.userId, displayName: session.displayName });
  assert.equal((await db.invitation.findUniqueOrThrow({ where: { id: second.id } })).status, "REVOKED");
  await expectDbError(
    "invitation révoquée refusée",
    () =>
      acceptInvitation({
        clerkUserId: `user_onb_${run}_mgr`,
        email: `manager.${run}@example.com`,
        displayName: "Manager",
        invitationId: second.id,
      }),
    /introuvable|déjà/,
  );
  console.log("  ✓ révocation : acceptation impossible");

  console.log("\nTous les contrôles d'intégration sont passés ✅");
}

main()
  .catch((error) => {
    console.error("\n❌", error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
