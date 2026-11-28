import { Effect } from "effect";

import { runEffect } from "@/effect/runtime";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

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

export const GET = routeHandler(async () => {
  const result = await runEffect(healthCheck);

  return Response.json(result);
});
