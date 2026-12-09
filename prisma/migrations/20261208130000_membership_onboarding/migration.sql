-- Onboarding with admin validation: membership status + requested role + contact,
-- and companies identified by a normalized name instead of a Clerk organization.

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED');

-- AlterTable: existing memberships stay valid (ACTIVE by default).
ALTER TABLE "Membership" ADD COLUMN     "contact" TEXT,
ADD COLUMN     "requestedRole" "Role",
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT,
ADD COLUMN     "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "nameKey" TEXT,
ALTER COLUMN "clerkOrgId" DROP NOT NULL;

-- Backfill nameKey (same normalization as lib/org/name.ts). On duplicate names only the
-- oldest company gets a key, so the unique index below can always be created.
UPDATE "Organization" o
SET "nameKey" = k."key"
FROM (
  SELECT "id",
         lower(regexp_replace(btrim("name"), '\s+', ' ', 'g')) AS "key",
         row_number() OVER (
           PARTITION BY lower(regexp_replace(btrim("name"), '\s+', ' ', 'g'))
           ORDER BY "createdAt"
         ) AS rn
  FROM "Organization"
) k
WHERE o."id" = k."id" AND k.rn = 1;

-- CreateIndex
CREATE INDEX "Membership_organizationId_status_idx" ON "Membership"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_nameKey_key" ON "Organization"("nameKey");
