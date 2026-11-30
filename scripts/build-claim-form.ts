import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { buildClaimFormTemplate } from "../src/features/claims/adapters/pdf/claim-form-template-builder";
import { CLAIM_FORM_TEMPLATE_ASSET_PATH } from "../src/features/claims/domain/claim-form";

async function main() {
  const bytes = await buildClaimFormTemplate();
  const target = path.join(process.cwd(), CLAIM_FORM_TEMPLATE_ASSET_PATH);

  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);

  console.log(`Wrote the claim form template to ${target}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
