import { readFile } from "node:fs/promises";
import path from "node:path";

import { Effect, Layer } from "effect";

import { ClaimFormFillError } from "@/lib/errors";

import {
  ClaimFormTemplateSource,
  type ClaimFormTemplateShape,
} from "../../application/ports/claim-form-template";
import { CLAIM_FORM_TEMPLATE_VERSION } from "../../domain/claim-form";

export const FileClaimFormTemplateLive = Layer.succeed(
  ClaimFormTemplateSource,
  {
    load: () =>
      Effect.tryPromise({
        try: async () => ({
          version: CLAIM_FORM_TEMPLATE_VERSION,
          bytes: new Uint8Array(
            await readFile(
              path.join(
                process.cwd(),
                "assets",
                "claim-form",
                "atlantica-auto-claim-form.pdf",
              ),
            ),
          ),
        }),
        catch: (cause) =>
          new ClaimFormFillError({
            message: "Could not read the claim form template.",
            reason: "TEMPLATE_MISSING",
            cause,
          }),
      }),
  } satisfies ClaimFormTemplateShape,
);
