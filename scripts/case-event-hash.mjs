import { createHash } from "node:crypto";

export const CASE_EVENT_HASH_VERSION = "sha256/v1";

function canonicalJson(value) {
  const canonicalize = (entry) => {
    if (entry === null) {
      return null;
    }

    if (Array.isArray(entry)) {
      return entry.map(canonicalize);
    }

    if (typeof entry === "object") {
      const sorted = {};

      for (const key of Object.keys(entry).sort()) {
        if (entry[key] !== undefined) {
          sorted[key] = canonicalize(entry[key]);
        }
      }

      return sorted;
    }

    return entry;
  };

  return JSON.stringify(canonicalize(value));
}

export function caseEventHash(input) {
  return createHash("sha256")
    .update(
      canonicalJson({
        v: CASE_EVENT_HASH_VERSION,
        claimId: input.claimId,
        seq: input.seq,
        id: input.id,
        actor: input.actor,
        type: input.type,
        payload: input.payload,
        createdAt: input.createdAt,
        prevHash: input.prevHash,
      }),
      "utf8",
    )
    .digest("hex");
}
