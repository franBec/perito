ALTER TABLE "case_events" ADD COLUMN "seq" integer;--> statement-breakpoint
ALTER TABLE "case_events" ADD COLUMN "prev_hash" text;--> statement-breakpoint
ALTER TABLE "case_events" ADD COLUMN "hash" text;--> statement-breakpoint
ALTER TABLE "case_events" ADD COLUMN "hash_version" text;--> statement-breakpoint
ALTER TABLE "claims" ADD COLUMN "audit_head_hash" text;--> statement-breakpoint
ALTER TABLE "claims" ADD COLUMN "audit_event_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
WITH ordered AS (
	SELECT "id", row_number() OVER (
		PARTITION BY "claim_id"
		ORDER BY "created_at", "id"
	)::int AS "rn"
	FROM "case_events"
)
UPDATE "case_events"
SET "seq" = "ordered"."rn"
FROM "ordered"
WHERE "case_events"."id" = "ordered"."id";--> statement-breakpoint
ALTER TABLE "case_events" ALTER COLUMN "seq" SET NOT NULL;--> statement-breakpoint
UPDATE "claims"
SET "audit_event_count" = "counts"."cnt"
FROM (
	SELECT "claim_id", count(*)::int AS "cnt"
	FROM "case_events"
	GROUP BY "claim_id"
) AS "counts"
WHERE "claims"."id" = "counts"."claim_id";--> statement-breakpoint
CREATE UNIQUE INDEX "case_events_claim_seq_uq" ON "case_events" USING btree ("claim_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "case_events_claim_hash_uq" ON "case_events" USING btree ("claim_id","hash") WHERE hash is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "case_events_claim_prev_hash_uq" ON "case_events" USING btree ("claim_id","prev_hash") WHERE prev_hash is not null;
