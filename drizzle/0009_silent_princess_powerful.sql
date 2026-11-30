CREATE TYPE "public"."coverage_clause_role" AS ENUM('CITED', 'EXCLUSION', 'FRANCHISE', 'DEADLINE');--> statement-breakpoint
CREATE TYPE "public"."coverage_verdict" AS ENUM('COVERED', 'NOT_COVERED', 'NEEDS_REVIEW');--> statement-breakpoint
CREATE TYPE "public"."escalation_reason" AS ENUM('INJURY', 'UNMATCHED_POLICY', 'UNSUPPORTED_CLAIM_TYPE', 'PROMPT_INJECTION', 'COVERAGE_EXCLUSION', 'COVERAGE_NOT_COVERED', 'COVERAGE_NEEDS_REVIEW', 'LOW_CONFIDENCE', 'COVERAGE_NO_CLAUSES', 'COVERAGE_MODEL_FAILED');--> statement-breakpoint
CREATE TYPE "public"."escalation_status" AS ENUM('OPEN', 'RESOLVED');--> statement-breakpoint
CREATE TABLE "coverage_assessment_clauses" (
	"id" text PRIMARY KEY NOT NULL,
	"assessment_id" text NOT NULL,
	"claim_id" text NOT NULL,
	"clause_ref" text NOT NULL,
	"role" "coverage_clause_role" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coverage_assessments" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"policy_id" text NOT NULL,
	"verdict" "coverage_verdict" NOT NULL,
	"summary" text NOT NULL,
	"confidence" integer NOT NULL,
	"notification_deadline" text,
	"run_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escalations" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"run_id" text,
	"reason" "escalation_reason" NOT NULL,
	"detail" text,
	"status" "escalation_status" DEFAULT 'OPEN' NOT NULL,
	"assigned_to" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "coverage_assessments_id_claim_id_uq" ON "coverage_assessments" USING btree ("id","claim_id");--> statement-breakpoint
ALTER TABLE "coverage_assessment_clauses" ADD CONSTRAINT "coverage_assessment_clauses_parent_fk" FOREIGN KEY ("assessment_id","claim_id") REFERENCES "public"."coverage_assessments"("id","claim_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coverage_assessment_clauses" ADD CONSTRAINT "coverage_assessment_clauses_clause_fk" FOREIGN KEY ("claim_id","clause_ref") REFERENCES "public"."policy_clauses"("claim_id","clause_ref") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coverage_assessments" ADD CONSTRAINT "coverage_assessments_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coverage_assessments" ADD CONSTRAINT "coverage_assessments_policy_id_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."policies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coverage_assessments" ADD CONSTRAINT "coverage_assessments_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coverage_assessment_clauses_claim_clause_idx" ON "coverage_assessment_clauses" USING btree ("claim_id","clause_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "coverage_assessment_clauses_assessment_clause_uq" ON "coverage_assessment_clauses" USING btree ("assessment_id","clause_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "coverage_assessments_claim_id_uq" ON "coverage_assessments" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "escalations_claim_created_idx" ON "escalations" USING btree ("claim_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "escalations_open_claim_uq" ON "escalations" USING btree ("claim_id") WHERE status = 'OPEN';