"use server";

import { revalidatePath } from "next/cache";
import { Effect } from "effect";
import { z } from "zod";

import { resetDemoData, type DemoResetCounts } from "@/features/claims";
import { runAction, type ActionResult } from "@/lib/action";
import { demoResetMode, isDemoResetAuthorized } from "@/lib/demo-token";
import { env } from "@/lib/env";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { requireSession } from "@/lib/session";

const resetInputSchema = z.object({
  token: z.string().max(512),
});

const INVALID_TOKEN_MESSAGE = "Invalid reset token.";
const DISABLED_MESSAGE =
  "Demo reset is disabled until DEMO_RESET_TOKEN is set on the server.";

export async function resetDemoDataAction(input: {
  token: string;
}): Promise<ActionResult<DemoResetCounts>> {
  const session = await requireSession();

  const result = await runAction(
    Effect.gen(function* () {
      const parsed = resetInputSchema.safeParse(input);

      if (!parsed.success) {
        return yield* Effect.fail(
          new ValidationError({
            message: "The reset token is too long.",
            fields: { token: ["The reset token is too long."] },
          }),
        );
      }

      const mode = demoResetMode({
        token: env.DEMO_RESET_TOKEN,
        nodeEnv: env.NODE_ENV,
      });

      if (
        !isDemoResetAuthorized({
          mode,
          provided: parsed.data.token,
          expected: env.DEMO_RESET_TOKEN,
        })
      ) {
        return yield* Effect.fail(
          new ForbiddenError({
            message:
              mode === "DISABLED" ? DISABLED_MESSAGE : INVALID_TOKEN_MESSAGE,
            reason:
              mode === "DISABLED"
                ? "DEMO_RESET_DISABLED"
                : "INVALID_DEMO_RESET_TOKEN",
          }),
        );
      }

      return yield* resetDemoData({
        actor: session.user.email,
        now: new Date(),
      });
    }),
  );

  if (result.ok) {
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/claims");
    revalidatePath("/approvals");
    revalidatePath("/handover");
  }

  return result;
}
