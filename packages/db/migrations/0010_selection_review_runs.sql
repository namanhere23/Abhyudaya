CREATE TABLE "selection_review_responses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"finding_id" text NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "selection_review_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"selection_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"principal" jsonb NOT NULL,
	"rubric" jsonb NOT NULL,
	"candidates" jsonb NOT NULL,
	"settings" jsonb NOT NULL,
	"analysis" jsonb NOT NULL,
	"advice" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lang" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"mode" text DEFAULT 'deterministic_only' NOT NULL,
	"fallback" text,
	"model" text,
	"lease_until" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	"reviewed_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "selection_review_scenarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"weights" jsonb NOT NULL,
	"analysis" jsonb NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "selection_rubric_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"selection_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"rubric" jsonb NOT NULL,
	"approved_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "selection_review_responses" ADD CONSTRAINT "selection_review_responses_run_id_selection_review_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."selection_review_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selection_review_runs" ADD CONSTRAINT "selection_review_runs_selection_id_selection_events_id_fk" FOREIGN KEY ("selection_id") REFERENCES "public"."selection_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selection_review_scenarios" ADD CONSTRAINT "selection_review_scenarios_run_id_selection_review_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."selection_review_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selection_rubric_versions" ADD CONSTRAINT "selection_rubric_versions_selection_id_selection_events_id_fk" FOREIGN KEY ("selection_id") REFERENCES "public"."selection_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "selection_review_responses_run_idx" ON "selection_review_responses" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "selection_review_request_unique" ON "selection_review_runs" USING btree ("selection_id","request_id");--> statement-breakpoint
CREATE INDEX "selection_review_pending_idx" ON "selection_review_runs" USING btree ("status","lease_until");--> statement-breakpoint
CREATE INDEX "selection_review_scenarios_run_idx" ON "selection_review_scenarios" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "selection_rubric_version_unique" ON "selection_rubric_versions" USING btree ("selection_id","version");