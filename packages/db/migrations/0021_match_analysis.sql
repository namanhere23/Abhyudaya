CREATE TABLE "match_analyses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sport_code" text NOT NULL,
	"court_code" text NOT NULL,
	"title" text NOT NULL,
	"recorded_on" date,
	"frame_rate" double precision NOT NULL,
	"duration_ms" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"model_version" text NOT NULL,
	"calibration" jsonb NOT NULL,
	"observations" jsonb NOT NULL,
	"outputs" jsonb NOT NULL,
	"confidence" double precision NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"insights" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"retention_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "match_participants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"analysis_id" uuid NOT NULL,
	"player_key" text NOT NULL,
	"team" text NOT NULL,
	"handedness" text NOT NULL,
	"athlete_id" uuid,
	"consent_checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_analysis_id_match_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."match_analyses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_analyses_created_by_idx" ON "match_analyses" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "match_analyses_retention_idx" ON "match_analyses" USING btree ("retention_until");--> statement-breakpoint
CREATE UNIQUE INDEX "match_participants_analysis_player_idx" ON "match_participants" USING btree ("analysis_id","player_key");--> statement-breakpoint
CREATE INDEX "match_participants_athlete_idx" ON "match_participants" USING btree ("athlete_id");