import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { DatabaseError } from "./errors";

describe("Effect scaffold", () => {
  it("runs a typed effect", async () => {
    const result = await Effect.runPromise(Effect.succeed(42));
    expect(result).toBe(42);
  });

  it("keeps the error tag", () => {
    const error = new DatabaseError({ cause: new Error("boom") });
    expect(error._tag).toBe("DatabaseError");
  });
});
