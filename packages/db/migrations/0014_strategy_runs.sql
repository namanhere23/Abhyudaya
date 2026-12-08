CREATE TABLE "strategy_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"revision_id" uuid NOT NULL,
	"state" text NOT NULL,
	"lease" uuid,
	"lease_until" timestamp with time zone,
	"evidence" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_runs" ADD CONSTRAINT "strategy_runs_revision_id_strategy_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."strategy_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategy_run_lease_idx" ON "strategy_runs" USING btree ("state","lease_until");--> statement-breakpoint
CREATE INDEX "strategy_run_revision_idx" ON "strategy_runs" USING btree ("revision_id","created_at");