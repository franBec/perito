CREATE TYPE "public"."escalation_resolution" AS ENUM('RERUN_FACTS', 'ASSIGN_POLICY', 'RERUN_COVERAGE', 'OVERRIDE_COVERAGE', 'REDRAFT_EMAIL', 'REVISE_SUBMISSION', 'CLOSE');--> statement-breakpoint
ALTER TYPE "public"."escalation_reason" ADD VALUE 'CLAIM_FACTS_LOW_CONFIDENCE';--> statement-breakpoint
ALTER TYPE "public"."escalation_reason" ADD VALUE 'CLAIM_FACTS_FAILED';--> statement-breakpoint
ALTER TYPE "public"."escalation_reason" ADD VALUE 'CLIENT_EMAIL_REJECTED';--> statement-breakpoint
ALTER TYPE "public"."escalation_reason" ADD VALUE 'SUBMISSION_REJECTED';--> statement-breakpoint
ALTER TYPE "public"."escalation_reason" ADD VALUE 'SUBMISSION_FAILED';--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN "resolution" "escalation_resolution";--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN "resolved_by" text;--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "escalations" ADD COLUMN "resolution_note" text;--> statement-breakpoint
CREATE INDEX "escalations_status_created_idx" ON "escalations" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "approvals_status_created_at_idx" ON "approvals" USING btree ("status","created_at");