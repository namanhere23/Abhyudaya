ALTER TABLE "wearable_credentials" ADD COLUMN "account_hash" text;--> statement-breakpoint
ALTER TABLE "wearable_credentials" ADD COLUMN "refresh_due" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wearable_credentials" ADD CONSTRAINT "wearable_credentials_account_hash_unique" UNIQUE("account_hash");