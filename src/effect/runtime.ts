import { ManagedRuntime } from "effect";

import { AppLayer } from "@/composition/app-layer";

export const runtime = ManagedRuntime.make(AppLayer);

export const runEffect: typeof runtime.runPromise = (effect, options) =>
  runtime.runPromise(effect, options);
