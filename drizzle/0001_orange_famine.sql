CREATE TYPE "public"."claim_state" AS ENUM('RECEIVED', 'TRIAGED', 'MATCHED', 'DOCS_CHECKED', 'DOCS_PENDING', 'READY', 'COVERAGE_CHECKED', 'FORM_FILLED', 'AWAITING_APPROVAL', 'SUBMITTED', 'CLOSED', 'NEEDS_HUMAN', 'RETRYING', 'DEAD');--> statement-breakpoint
CREATE TYPE "public"."claim_type" AS ENUM('AUTO_COLLISION', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('EMAIL', 'POLICY', 'CLAIM_FORM', 'FRIENDLY_STATEMENT', 'PHOTO', 'INVOICE', 'ESTIMATE', 'DRIVING_LICENSE', 'VEHICLE_REGISTRATION', 'OTHER');--> statement-breakpoint
CREATE TABLE "case_events" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"actor" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text,
	"policy_id" text,
	"state" "claim_state" DEFAULT 'RECEIVED' NOT NULL,
	"claim_type" "claim_type" NOT NULL,
	"summary" text,
	"version" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"nif" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"kind" "document_kind" NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"storage_key" text NOT NULL,
	"page_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policies" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"insurer" text NOT NULL,
	"policy_number" text NOT NULL,
	"plate" text NOT NULL,
	"franquia_cents" integer NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"coverage" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_policy_id_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."policies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policies" ADD CONSTRAINT "policies_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_events_claim_id_created_at_idx" ON "case_events" USING btree ("claim_id","created_at");--> statement-breakpoint
CREATE INDEX "claims_client_id_idx" ON "claims" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "claims_policy_id_idx" ON "claims" USING btree ("policy_id");--> statement-breakpoint
CREATE INDEX "claims_state_idx" ON "claims" USING btree ("state");--> statement-breakpoint
CREATE INDEX "documents_claim_id_idx" ON "documents" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "policies_client_id_idx" ON "policies" USING btree ("client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "policies_insurer_policy_number_idx" ON "policies" USING btree ("insurer","policy_number");