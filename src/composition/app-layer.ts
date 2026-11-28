import "server-only";

import { Layer } from "effect";

import { DbLive } from "@/effect/services/db";

export const AppLayer = Layer.mergeAll(DbLive);
