CREATE TYPE "public"."form_field_source" AS ENUM('FACTS', 'POLICY_RECORD', 'CLIENT', 'COMPUTED', 'ADVISOR_INPUT');--> statement-breakpoint
CREATE TABLE "form_fields" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"field_key" text NOT NULL,
	"label" text NOT NULL,
	"template_field" text NOT NULL,
	"value" text,
	"required" boolean NOT NULL,
	"source" "form_field_source" NOT NULL,
	"source_document_id" text,
	"source_page_number" integer,
	"source_quote" text,
	"confidence" integer,
	"position" integer NOT NULL,
	"template_version" text NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "form_fields" ADD CONSTRAINT "form_fields_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_fields" ADD CONSTRAINT "form_fields_source_document_id_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_fields_claim_position_idx" ON "form_fields" USING btree ("claim_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "form_fields_claim_field_key_uq" ON "form_fields" USING btree ("claim_id","field_key");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_claim_claim_form_uq" ON "documents" USING btree ("claim_id") WHERE kind = 'CLAIM_FORM';