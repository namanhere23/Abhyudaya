CREATE TABLE "push_up_experiments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"athlete_id" uuid NOT NULL,
	"baseline_id" uuid NOT NULL,
	"state" text NOT NULL,
	"details" jsonb NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_up_experiments_baseline_id_unique" UNIQUE("baseline_id")
);
--> statement-breakpoint
ALTER TABLE "push_up_experiments" ADD CONSTRAINT "push_up_experiments_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_up_experiments" ADD CONSTRAINT "push_up_experiments_baseline_id_video_analyses_id_fk" FOREIGN KEY ("baseline_id") REFERENCES "public"."video_analyses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_up_experiments_athlete_idx" ON "push_up_experiments" USING btree ("athlete_id");