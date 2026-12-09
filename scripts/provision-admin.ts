/**
 * Creates (or repairs) an administrator account.
 *
 *   npm run admin:provision -- guirogerard@gmail.com "Nova-Paie"
 *
 *  1. Finds the Clerk user with this e-mail, or creates it (e-mail already verified, no password:
 *     the person signs in with the e-mail code, or uses "mot de passe oublié" to choose one).
 *  2. Gives that user an ACTIVE ADMIN membership of the company (created if it does not exist),
 *     so the first sign-in goes straight to /admin. Safe to run several times.
 */
import "./load-env";
import { ensureUser } from "@/lib/auth/user";
import { db } from "@/lib/db";
import { bootstrapOrganization } from "@/lib/org/bootstrap";
import { cleanCompanyName, companyKey } from "@/lib/org/name";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const company = cleanCompanyName(process.argv[3] ?? "Nova-Paie");
  if (!email || !email.includes("@")) throw new Error('Usage: npm run admin:provision -- <email> ["Company"]');
  if (!process.env.CLERK_SECRET_KEY) throw new Error("CLERK_SECRET_KEY is missing from the environment.");

  const secretKey = process.env.CLERK_SECRET_KEY;
  const clerk = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(`https://api.clerk.com/v1${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`Clerk API ${res.status}: ${await res.text()}`);
    return (await res.json()) as T;
  };
  interface ClerkUser {
    id: string;
    first_name: string | null;
    last_name: string | null;
  }

  const found = await clerk<ClerkUser[]>(`/users?email_address=${encodeURIComponent(email)}&limit=1`);
  let user = found[0];
  if (user) {
    console.log("Clerk user already exists.");
  } else {
    user = await clerk<ClerkUser>("/users", {
      method: "POST",
      body: JSON.stringify({ email_address: [email], skip_password_requirement: true }),
    });
    console.log("Clerk user created.");
  }
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ") || email.split("@")[0];

  const existing = await db.membership.findFirst({
    where: { clerkUserId: user.id, status: "ACTIVE" },
    include: { organization: true },
  });
  if (existing) {
    if (existing.role !== "ADMIN") {
      await db.membership.update({
        where: { id: existing.id },
        data: { role: "ADMIN", reviewedBy: "provision-admin", reviewedAt: new Date() },
      });
      console.log(`Membership of "${existing.organization.name}" promoted to ADMIN.`);
    } else {
      console.log(`Already an active ADMIN of "${existing.organization.name}".`);
    }
    return;
  }

  const key = companyKey(company);
  let org = await db.organization.findUnique({ where: { nameKey: key } });
  if (!org) {
    org = await db.organization.create({
      data: { name: company, nameKey: key, email },
    });
    await bootstrapOrganization(org.id);
    console.log(`Organization "${company}" created.`);
  } else {
    await bootstrapOrganization(org.id);
  }

  const appUser = await ensureUser({ clerkUserId: user.id, email, displayName: fullName });
  await db.membership.upsert({
    where: { organizationId_clerkUserId: { organizationId: org.id, clerkUserId: user.id } },
    create: {
      organizationId: org.id,
      userId: appUser.id,
      clerkUserId: user.id,
      role: "ADMIN",
      status: "ACTIVE",
      requestedRole: "ADMIN",
      email,
      displayName: fullName,
      contact: email,
      reviewedBy: "provision-admin",
      reviewedAt: new Date(),
    },
    update: {
      userId: appUser.id,
      role: "ADMIN",
      status: "ACTIVE",
      email,
      displayName: fullName,
      reviewedBy: "provision-admin",
      reviewedAt: new Date(),
    },
  });

  console.log(`ADMIN of "${company}" (${key}) ready. Sign-in lands on /admin.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
