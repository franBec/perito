import { Layer, ManagedRuntime } from "effect";

import { DbLive } from "./services/db";

export const AppLayer = Layer.mergeAll(DbLive);

export const runtime = ManagedRuntime.make(AppLayer);

export const runEffect: typeof runtime.runPromise = (effect, options) =>
  runtime.runPromise(effect, options);
