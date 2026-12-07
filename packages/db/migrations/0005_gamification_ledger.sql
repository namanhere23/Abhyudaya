DROP INDEX "xp_subject_idx";--> statement-breakpoint
ALTER TABLE "xp_ledger" ADD COLUMN "earned_on" date DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "pr_unique" ON "personal_records" USING btree ("athlete_id","test_code","result_id");--> statement-breakpoint
CREATE INDEX "xp_subject_idx" ON "xp_ledger" USING btree ("subject_type","subject_id","earned_on");