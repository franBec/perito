import { Layer } from "effect";

import { FileDemoPacketSourceLive } from "@/features/claims/adapters/demo/file-demo-packet-source";
import { UnpdfTextExtractorLive } from "@/features/claims/adapters/extraction/unpdf-text-extractor";
import { ClaimFactsRepositoryLive } from "@/features/claims/adapters/persistence/claim-facts-repository";
import { ClaimsRepositoryLive } from "@/features/claims/adapters/persistence/claims-repository";
import { PolicyClausesRepositoryLive } from "@/features/claims/adapters/persistence/policy-clauses-repository";
import { PolicyMatchRepositoryLive } from "@/features/claims/adapters/persistence/policy-match-repository";
import { LocalDocumentStorageLive } from "@/features/claims/adapters/storage/local-document-storage";
import { JobsRepositoryLive } from "@/features/jobs/adapters/persistence/jobs-repository";
import { FixtureLlmLive } from "@/features/llm/adapters/fixture/fixture-llm";
import { OpenRouterLlmLive } from "@/features/llm/adapters/openrouter/openrouter-llm";
import { DbLive } from "@/effect/services/db";
import { env } from "@/lib/env";

const LlmLive =
  env.LLM_MODE === "fixture" ? FixtureLlmLive : OpenRouterLlmLive;

export const AppLayer = Layer.mergeAll(
  DbLive,
  ClaimsRepositoryLive.pipe(Layer.provide(DbLive)),
  ClaimFactsRepositoryLive.pipe(Layer.provide(DbLive)),
  PolicyMatchRepositoryLive.pipe(Layer.provide(DbLive)),
  PolicyClausesRepositoryLive.pipe(Layer.provide(DbLive)),
  JobsRepositoryLive.pipe(Layer.provide(DbLive)),
  LocalDocumentStorageLive,
  FileDemoPacketSourceLive,
  UnpdfTextExtractorLive,
  LlmLive,
);
