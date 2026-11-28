import { Layer } from "effect";

import { FileDemoPacketSourceLive } from "@/features/claims/adapters/demo/file-demo-packet-source";
import { UnpdfTextExtractorLive } from "@/features/claims/adapters/extraction/unpdf-text-extractor";
import { ClaimsRepositoryLive } from "@/features/claims/adapters/persistence/claims-repository";
import { LocalDocumentStorageLive } from "@/features/claims/adapters/storage/local-document-storage";
import { JobsRepositoryLive } from "@/features/jobs/adapters/persistence/jobs-repository";
import { DbLive } from "@/effect/services/db";

export const AppLayer = Layer.mergeAll(
  DbLive,
  ClaimsRepositoryLive.pipe(Layer.provide(DbLive)),
  JobsRepositoryLive.pipe(Layer.provide(DbLive)),
  LocalDocumentStorageLive,
  FileDemoPacketSourceLive,
  UnpdfTextExtractorLive,
);
