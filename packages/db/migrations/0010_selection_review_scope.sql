ALTER TABLE "selection_events" ADD COLUMN "scope_level" text;--> statement-breakpoint
ALTER TABLE "selection_events" ADD COLUMN "scope_id" uuid;--> statement-breakpoint
ALTER TABLE "selection_events" ADD COLUMN "review_revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "selection_events_scope_idx" ON "selection_events" USING btree ("scope_level","scope_id");--> statement-breakpoint
ALTER TABLE "selection_events" ADD CONSTRAINT "selection_events_scope_check" CHECK (("selection_events"."scope_level" is null and "selection_events"."scope_id" is null) or
    ("selection_events"."scope_level" = 'state' and "selection_events"."scope_id" is null) or
    ("selection_events"."scope_level" = 'division' and "selection_events"."scope_id" is not null));