ALTER TABLE "selection_events" DROP CONSTRAINT "selection_events_scope_check";--> statement-breakpoint
ALTER TABLE "selection_events" ADD CONSTRAINT "selection_events_scope_check" CHECK (coalesce(("selection_events"."scope_level" is null and "selection_events"."scope_id" is null) or
    ("selection_events"."scope_level" = 'state' and "selection_events"."scope_id" is null) or
    ("selection_events"."scope_level" = 'division' and "selection_events"."scope_id" is not null), false));