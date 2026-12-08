CREATE TABLE "strategy_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"revision_id" uuid NOT NULL,
	"state" text NOT NULL,
	"digest" text NOT NULL,
	"reviewer_id" uuid,
	"reason" text,
	"due_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strategy_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"review_id" uuid NOT NULL,
	"result_id" uuid NOT NULL,
	"completed_result_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "strategy_reviews" ADD CONSTRAINT "strategy_reviews_revision_id_strategy_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."strategy_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_tasks" ADD CONSTRAINT "strategy_tasks_review_id_strategy_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."strategy_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_review_revision" ON "strategy_reviews" USING btree ("revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_task_source" ON "strategy_tasks" USING btree ("review_id","result_id");