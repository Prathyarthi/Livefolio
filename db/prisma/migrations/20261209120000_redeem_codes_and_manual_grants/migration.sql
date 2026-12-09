-- CreateTable
CREATE TABLE "redeem_codes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT,
    "durationMonths" INTEGER NOT NULL,
    "maxRedemptions" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redeem_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "redeem_code_allowed_emails" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "email" TEXT NOT NULL,

    CONSTRAINT "redeem_code_allowed_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "redemptions" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_grants" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "durationMonths" INTEGER,
    "endsAt" TIMESTAMP(3),
    "grantedBy" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),
    "note" TEXT,
    "resultingUntil" TIMESTAMP(3),

    CONSTRAINT "manual_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "redeem_codes_code_key" ON "redeem_codes"("code");

-- CreateIndex
CREATE INDEX "redeem_code_allowed_emails_email_idx" ON "redeem_code_allowed_emails"("email");

-- CreateIndex
CREATE UNIQUE INDEX "redeem_code_allowed_emails_codeId_email_key" ON "redeem_code_allowed_emails"("codeId", "email");

-- CreateIndex
CREATE INDEX "redemptions_userId_idx" ON "redemptions"("userId");

-- CreateIndex
CREATE INDEX "redemptions_redeemedAt_idx" ON "redemptions"("redeemedAt");

-- CreateIndex
CREATE UNIQUE INDEX "redemptions_codeId_userId_key" ON "redemptions"("codeId", "userId");

-- CreateIndex
CREATE INDEX "manual_grants_email_idx" ON "manual_grants"("email");

-- CreateIndex
CREATE INDEX "manual_grants_grantedAt_idx" ON "manual_grants"("grantedAt");

-- CreateIndex
CREATE INDEX "manual_grants_appliedAt_idx" ON "manual_grants"("appliedAt");

-- AddForeignKey
ALTER TABLE "redeem_code_allowed_emails" ADD CONSTRAINT "redeem_code_allowed_emails_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "redeem_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "redeem_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
