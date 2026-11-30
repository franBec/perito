CREATE TYPE "public"."eval_case_category" AS ENUM('CLEAN', 'MISSING_DOCUMENTS', 'INJURY', 'POLICY_MISMATCH', 'EXCLUSION', 'PROMPT_INJECTION', 'UNSUPPORTED_CLAIM_TYPE', 'BROKEN_PDF');--> statement-breakpoint
CREATE TYPE "public"."eval_case_status" AS ENUM('RUNNING', 'PASSED', 'FAILED', 'ERROR');--> statement-breakpoint
CREATE TYPE "public"."eval_result_kind" AS ENUM('STATE', 'FACT', 'CHECKLIST', 'ESCALATION', 'COVERAGE', 'DOCUMENT', 'SECURITY', 'GATE', 'FORM');--> statement-breakpoint
CREATE TYPE "public"."eval_run_mode" AS ENUM('fixture', 'live');--> statement-breakpoint
CREATE TYPE "public"."eval_run_status" AS ENUM('RUNNING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TABLE "eval_cases" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"case_key" text NOT NULL,
	"position" integer NOT NULL,
	"category" "eval_case_category" NOT NULL,
	"status" "eval_case_status" DEFAULT 'RUNNING' NOT NULL,
	"claim_id" text,
	"expected_state" text NOT NULL,
	"terminal_state" text,
	"failure_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metrics" jsonb,
	"latency_ms" integer,
	"cost_usd_micros" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_results" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"case_id" text NOT NULL,
	"assertion" text NOT NULL,
	"kind" "eval_result_kind" NOT NULL,
	"expected" text,
	"actual" text,
	"passed" boolean NOT NULL,
	"detail" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"status" "eval_run_status" DEFAULT 'RUNNING' NOT NULL,
	"mode" "eval_run_mode" NOT NULL,
	"dataset_version" text NOT NULL,
	"case_count" integer NOT NULL,
	"passed_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"duration_ms" integer,
	"prompt_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"models" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"metrics" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "claims" ADD COLUMN "is_eval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_results" ADD CONSTRAINT "eval_results_case_id_eval_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."eval_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_run_case_key_uq" ON "eval_cases" USING btree ("run_id","case_key");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_run_position_uq" ON "eval_cases" USING btree ("run_id","position");--> statement-breakpoint
CREATE INDEX "eval_cases_run_status_idx" ON "eval_cases" USING btree ("run_id","status");--> statement-breakpoint
CREATE INDEX "eval_cases_claim_id_idx" ON "eval_cases" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_results_case_assertion_uq" ON "eval_results" USING btree ("case_id","assertion");--> statement-breakpoint
CREATE INDEX "eval_results_run_kind_idx" ON "eval_results" USING btree ("run_id","kind");--> statement-breakpoint
CREATE INDEX "eval_results_case_passed_idx" ON "eval_results" USING btree ("case_id","passed");--> statement-breakpoint
CREATE INDEX "eval_runs_started_at_idx" ON "eval_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "eval_runs_status_idx" ON "eval_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "claims_is_eval_created_at_idx" ON "claims" USING btree ("is_eval","created_at");