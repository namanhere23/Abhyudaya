CREATE TABLE "strategy_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"owner_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"competition_id" uuid NOT NULL,
	"label" text NOT NULL,
	"objective" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_revisions" ADD CONSTRAINT "strategy_revisions_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_revision_unique" ON "strategy_revisions" USING btree ("plan_id","revision");--> statement-breakpoint
CREATE INDEX "strategy_owner_idx" ON "strategy_revisions" USING btree ("owner_id","position_id");--> statement-breakpoint
CREATE INDEX "strategy_comp_idx" ON "strategy_revisions" USING btree ("competition_id");