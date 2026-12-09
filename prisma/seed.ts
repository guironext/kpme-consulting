/**
 * Optional demo data: the fictitious company "Société Démo SARL" with 12 employees.
 *
 *   npm run db:seed
 *
 * The company has no user yet: provision an admin with `npm run admin:provision`, then invite
 * collaborators from Utilisateurs et rôles. Names and figures are fictitious.
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { bootstrapOrganization } from "@/lib/org/bootstrap";
import { companyKey } from "@/lib/org/name";

const COMPANY = "Société Démo SARL";

const PEOPLE: Array<[string, string, "M" | "F", number, number, string, string]> = [
  // firstName, lastName, gender, base salary, tax parts, hire date, position
  ["Awa", "Koné", "F", 850_000, 3, "2016-03-01", "Directrice administrative"],
  ["Yao", "Kouassi", "M", 620_000, 2.5, "2018-07-15", "Comptable"],
  ["Mariam", "Traoré", "F", 480_000, 2, "2019-01-10", "Assistante RH"],
  ["Serge", "N'Guessan", "M", 390_000, 1, "2020-09-01", "Commercial"],
  ["Fatou", "Bamba", "F", 325_000, 1.5, "2021-02-01", "Secrétaire"],
  ["Koffi", "Aka", "M", 275_000, 3, "2017-11-20", "Technicien"],
  ["Adjoua", "Yapi", "F", 240_000, 1, "2022-05-02", "Caissière"],
  ["Ibrahim", "Ouattara", "M", 210_000, 2, "2023-01-16", "Chauffeur"],
  ["Nathalie", "Diallo", "F", 185_000, 1, "2023-06-01", "Standardiste"],
  ["Jean-Marc", "Gbagbo", "M", 150_000, 1, "2024-02-05", "Agent d'entretien"],
  ["Hamed", "Sylla", "M", 1_450_000, 4, "2012-04-02", "Directeur général"],
  ["Rose", "Tano", "F", 95_000, 1, "2024-09-01", "Stagiaire"],
];

async function main() {
  const existing = await db.organization.findUnique({ where: { nameKey: companyKey(COMPANY) } });
  if (existing && (await db.employee.count({ where: { organizationId: existing.id } })) > 0) {
    console.log("Cette organisation contient déjà des salariés : seed ignoré.");
    return;
  }
  const org =
    existing ??
    (await db.organization.create({
      data: { name: COMPANY, nameKey: companyKey(COMPANY), legalName: COMPANY, city: "Abidjan", taxRegime: "Réel normal" },
    }));
  if (!existing) await bootstrapOrganization(org.id);

  const [establishment, department] = await Promise.all([
    db.establishment.create({ data: { organizationId: org.id, name: "Siège – Abidjan Plateau" } }),
    db.department.create({ data: { organizationId: org.id, name: "Administration" } }),
  ]);

  let n = 0;
  for (const [firstName, lastName, gender, baseSalary, taxParts, hire, positionTitle] of PEOPLE) {
    n += 1;
    const position = await db.position.create({ data: { organizationId: org.id, title: positionTitle } });
    const isIntern = positionTitle === "Stagiaire";
    await db.employee.create({
      data: {
        organizationId: org.id,
        matricule: `M${String(n).padStart(4, "0")}`,
        firstName,
        lastName,
        gender,
        taxParts,
        maritalStatus: taxParts > 1 ? "MARRIED" : "SINGLE",
        hireDate: new Date(`${hire}T00:00:00.000Z`),
        establishmentId: establishment.id,
        departmentId: department.id,
        positionId: position.id,
        contracts: {
          create: {
            organizationId: org.id,
            type: isIntern ? "STAGE" : "CDI",
            startDate: new Date(`${hire}T00:00:00.000Z`),
            positionId: position.id,
            baseSalary,
          },
        },
      },
    });
  }
  console.log(`✓ Organisation démo prête avec ${PEOPLE.length} salariés.`);
}

main().finally(() => db.$disconnect());
