import { Layer } from "effect";

import { FileClientReplySourceLive } from "@/features/claims/adapters/demo/file-client-reply-source";
import { FileClaimFormTemplateLive } from "@/features/claims/adapters/demo/file-claim-form-template";
import { FileDemoPacketSourceLive } from "@/features/claims/adapters/demo/file-demo-packet-source";
import { FileDemoSeedSourceLive } from "@/features/claims/adapters/demo/file-demo-seed-source";
import { UnpdfTextExtractorLive } from "@/features/claims/adapters/extraction/unpdf-text-extractor";
import { ApprovalRepositoryLive } from "@/features/claims/adapters/persistence/approval-repository";
import { ClaimFactsRepositoryLive } from "@/features/claims/adapters/persistence/claim-facts-repository";
import { ClaimFormRepositoryLive } from "@/features/claims/adapters/persistence/claim-form-repository";
import { ChecklistRepositoryLive } from "@/features/claims/adapters/persistence/checklist-repository";
import { ClaimsRepositoryLive } from "@/features/claims/adapters/persistence/claims-repository";
import { CoverageRepositoryLive } from "@/features/claims/adapters/persistence/coverage-repository";
import { DemoResetRepositoryLive } from "@/features/claims/adapters/persistence/demo-reset-repository";
import { HandoverRepositoryLive } from "@/features/claims/adapters/persistence/handover-repository";
import { PolicyClausesRepositoryLive } from "@/features/claims/adapters/persistence/policy-clauses-repository";
import { PolicyMatchRepositoryLive } from "@/features/claims/adapters/persistence/policy-match-repository";
import { SubmissionRepositoryLive } from "@/features/claims/adapters/persistence/submission-repository";
import { EvalRepositoryLive } from "@/features/evals/adapters/persistence/eval-repository";
import { PdfLibClaimFormFillerLive } from "@/features/claims/adapters/pdf/pdf-lib-claim-form-filler";
import { LocalDocumentStorageLive } from "@/features/claims/adapters/storage/local-document-storage";
import { assertSupportedEmailGateway } from "@/features/email";
import { MockEmailGatewayLive } from "@/features/email/adapters/mock/mock-email-gateway";
import { assertSupportedInsurerGateway } from "@/features/insurer";
import { MockInsurerGatewayLive } from "@/features/insurer/adapters/mock/mock-insurer-gateway";
import { JobsRepositoryLive } from "@/features/jobs/adapters/persistence/jobs-repository";
import { FixtureLlmLive } from "@/features/llm/adapters/fixture/fixture-llm";
import { openRouterLlmLive } from "@/features/llm/adapters/openrouter/openrouter-llm";
import { DbLive } from "@/effect/services/db";
import { env } from "@/lib/env";

assertSupportedEmailGateway(env.EMAIL_GATEWAY);
assertSupportedInsurerGateway(env.INSURER_GATEWAY);

const LlmLive =
  env.LLM_MODE === "fixture"
    ? FixtureLlmLive
    : openRouterLlmLive({
        apiKey: env.OPENROUTER_API_KEY,
        primaryModel: env.OPENROUTER_MODEL_PRIMARY,
        fallbackModel: env.OPENROUTER_MODEL_FALLBACK,
        timeoutMs: env.OPENROUTER_TIMEOUT_MS,
      });

export const AppLayer = Layer.mergeAll(
  DbLive,
  ClaimsRepositoryLive.pipe(Layer.provide(DbLive)),
  ClaimFactsRepositoryLive.pipe(Layer.provide(DbLive)),
  PolicyMatchRepositoryLive.pipe(Layer.provide(DbLive)),
  PolicyClausesRepositoryLive.pipe(Layer.provide(DbLive)),
  ChecklistRepositoryLive.pipe(Layer.provide(DbLive)),
  CoverageRepositoryLive.pipe(Layer.provide(DbLive)),
  ClaimFormRepositoryLive.pipe(Layer.provide(DbLive)),
  ApprovalRepositoryLive.pipe(Layer.provide(DbLive)),
  HandoverRepositoryLive.pipe(Layer.provide(DbLive)),
  SubmissionRepositoryLive.pipe(Layer.provide(DbLive)),
  DemoResetRepositoryLive.pipe(Layer.provide(DbLive)),
  EvalRepositoryLive.pipe(Layer.provide(DbLive)),
  JobsRepositoryLive.pipe(Layer.provide(DbLive)),
  LocalDocumentStorageLive,
  FileDemoPacketSourceLive,
  FileClientReplySourceLive,
  FileClaimFormTemplateLive,
  FileDemoSeedSourceLive,
  PdfLibClaimFormFillerLive,
  UnpdfTextExtractorLive,
  MockEmailGatewayLive,
  MockInsurerGatewayLive,
  LlmLive,
);
