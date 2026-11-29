CREATE TABLE "CheckIn" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT,
    "weekStart" DATE NOT NULL,
    "progress" VARCHAR(2000) NOT NULL,
    "blockers" VARCHAR(2000) NOT NULL,
    "help" VARCHAR(2000) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CheckIn_progress_check" CHECK (char_length(btrim("progress")) > 0),
    CONSTRAINT "CheckIn_week_check" CHECK (EXTRACT(ISODOW FROM "weekStart") = 1),
    CONSTRAINT "CheckIn_version_check" CHECK ("version" >= 0)
);
CREATE UNIQUE INDEX "CheckIn_projectId_authorId_weekStart_key" ON "CheckIn"("projectId", "authorId", "weekStart");
CREATE INDEX "CheckIn_projectId_weekStart_createdAt_id_idx" ON "CheckIn"("projectId", "weekStart", "createdAt", "id");
CREATE INDEX "CheckIn_authorId_idx" ON "CheckIn"("authorId");
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
