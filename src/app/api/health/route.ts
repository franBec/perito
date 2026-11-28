import { Effect } from "effect";

import { DatabaseError } from "@/effect/errors";
import { runEffect } from "@/effect/runtime";
import { Db } from "@/effect/services/db";

export const runtime = "nodejs";

const healthCheck = Effect.gen(function* () {
  const { client } = yield* Db;

  yield* Effect.tryPromise({
    try: () => client`select 1`,
    catch: (cause) => new DatabaseError({ cause }),
  });

  return {
    ok: true,
    service: "perito",
  };
});

export async function GET() {
  try {
    const result = await runEffect(healthCheck);
    return Response.json(result);
  } catch {
    return Response.json({ ok: false, service: "perito" }, { status: 503 });
  }
}
