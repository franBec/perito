import { Context, Layer } from "effect";

import { client, db } from "@/db";

export type DbShape = {
  db: typeof db;
  client: typeof client;
};

export class Db extends Context.Service<Db, DbShape>()("Db") {}

export const DbLive = Layer.succeed(Db, {
  db,
  client,
});
