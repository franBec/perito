import { Layer, ManagedRuntime } from "effect";

import { AppLayer } from "@/composition/app-layer";

export type AppServices = Layer.Success<typeof AppLayer>;

export const runtime = ManagedRuntime.make(AppLayer);

export const runEffect: typeof runtime.runPromise = (effect, options) =>
  runtime.runPromise(effect, options);
