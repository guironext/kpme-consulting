-- Explicit User identity; Membership keeps the Role per organization.

CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "email" TEXT,
    "displayName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_clerkUserId_key" ON "User"("clerkUserId");
CREATE INDEX "User_email_idx" ON "User"("email");

-- One User per distinct Clerk id already present on memberships.
INSERT INTO "User" ("id", "clerkUserId", "email", "displayName", "createdAt", "updatedAt")
SELECT
  md5("clerkUserId"),
  "clerkUserId",
  (ARRAY_AGG("email" ORDER BY "createdAt" ASC) FILTER (WHERE "email" IS NOT NULL))[1],
  (ARRAY_AGG("displayName" ORDER BY "createdAt" ASC) FILTER (WHERE "displayName" IS NOT NULL))[1],
  MIN("createdAt"),
  MAX("updatedAt")
FROM "Membership"
GROUP BY "clerkUserId";

ALTER TABLE "Membership" ADD COLUMN "userId" TEXT;

UPDATE "Membership" m
SET "userId" = u."id"
FROM "User" u
WHERE u."clerkUserId" = m."clerkUserId";

ALTER TABLE "Membership" ALTER COLUMN "userId" SET NOT NULL;

CREATE UNIQUE INDEX "Membership_organizationId_userId_key" ON "Membership"("organizationId", "userId");
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");
CREATE INDEX "Membership_organizationId_role_idx" ON "Membership"("organizationId", "role");

ALTER TABLE "Membership"
  ADD CONSTRAINT "Membership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
