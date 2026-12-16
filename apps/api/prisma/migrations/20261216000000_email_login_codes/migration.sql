ALTER TABLE "activation_tokens"
ADD COLUMN "failed_attempts" INTEGER NOT NULL DEFAULT 0;
