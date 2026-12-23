UPDATE "User"
SET "portalPassword" = NULL
WHERE "portalPassword" IS NOT NULL;
