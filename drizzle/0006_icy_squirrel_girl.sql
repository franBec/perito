CREATE TABLE "policy_clauses" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"policy_id" text NOT NULL,
	"document_id" text NOT NULL,
	"clause_ref" text NOT NULL,
	"title" text NOT NULL,
	"coverage_topic" text NOT NULL,
	"page_number" integer NOT NULL,
	"quote" text NOT NULL,
	"confidence" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "kind" text DEFAULT 'CLAIM_FACTS' NOT NULL;--> statement-breakpoint
ALTER TABLE "claims" ADD COLUMN "policy_match_method" text;--> statement-breakpoint
ALTER TABLE "policy_clauses" ADD CONSTRAINT "policy_clauses_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_clauses" ADD CONSTRAINT "policy_clauses_policy_id_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."policies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_clauses" ADD CONSTRAINT "policy_clauses_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "policy_clauses_claim_id_idx" ON "policy_clauses" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "policy_clauses_policy_id_idx" ON "policy_clauses" USING btree ("policy_id");--> statement-breakpoint
CREATE UNIQUE INDEX "policy_clauses_claim_id_clause_ref_idx" ON "policy_clauses" USING btree ("claim_id","clause_ref");