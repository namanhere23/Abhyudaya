CREATE UNIQUE INDEX "coach_summary_unique" ON "coach_summaries" USING btree ("coach_id","sport_id","period_end","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_participation_once" ON "feedback_participation" USING btree ("survey_id","athlete_id");--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_surveys_coach_term" ON "feedback_surveys" USING btree ("coach_id","term");