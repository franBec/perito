CREATE TYPE "public"."checklist_item_status" AS ENUM('PRESENT', 'MISSING', 'INVALID', 'NEEDS_REVIEW');--> statement-breakpoint
CREATE TABLE "checklist_items" (
	"id" text PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"item_key" text NOT NULL,
	"label" text NOT NULL,
	"required" boolean NOT NULL,
	"status" "checklist_item_status" NOT NULL,
	"evidence_document_id" text,
	"detail" text,
	"position" integer NOT NULL,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_claim_id_id_unique" UNIQUE("claim_id","id");--> statement-breakpoint
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_claim_evidence_fk" FOREIGN KEY ("claim_id","evidence_document_id") REFERENCES "public"."documents"("claim_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checklist_items_claim_id_idx" ON "checklist_items" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "checklist_items_claim_id_position_idx" ON "checklist_items" USING btree ("claim_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "checklist_items_claim_id_item_key_idx" ON "checklist_items" USING btree ("claim_id","item_key");
