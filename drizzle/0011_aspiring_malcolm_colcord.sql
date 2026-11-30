CREATE TYPE "public"."submission_status" AS ENUM('PENDING', 'RETRYING', 'SUBMITTED', 'FAILED');--> statement-breakpoint
ALTER TYPE "public"."approval_type" ADD VALUE 'CLAIM_SUBMIT';--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"approval_id" text NOT NULL,
	"gateway" text NOT NULL,
	"status" "submission_status" DEFAULT 'PENDING' NOT NULL,
	"idempotency_key" text NOT NULL,
	"form_document_id" text NOT NULL,
	"form_sha256" text NOT NULL,
	"simulate_outage" boolean DEFAULT false NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"reference" text,
	"last_error" text,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_approval_id_approvals_id_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."approvals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_claim_form_fk" FOREIGN KEY ("claim_id","form_document_id") REFERENCES "public"."documents"("claim_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_claim_id_uq" ON "submissions" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_approval_id_uq" ON "submissions" USING btree ("approval_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_idempotency_key_uq" ON "submissions" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_reference_uq" ON "submissions" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "submissions_status_idx" ON "submissions" USING btree ("status");