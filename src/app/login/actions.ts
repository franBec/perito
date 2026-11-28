"use server";

import { Effect } from "effect";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/lib/action";
import { runAction } from "@/lib/action";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { toAppErrorShape } from "@/lib/error-shape";
import { UnauthenticatedError, ValidationError } from "@/lib/errors";

export type LoginState = FormState;

const loginSchema = z.object({
  password: z.string().min(1, "Enter the demo password."),
});

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const error = new ValidationError({
      message: "Enter the demo password.",
      fields: { password: ["Enter the demo password."] },
    });

    return { error: toAppErrorShape(error, crypto.randomUUID()) };
  }

  const requestHeaders = await headers();
  const result = await runAction(
    Effect.tryPromise({
      try: () =>
        auth.api.signInEmail({
          body: {
            email: env.DEMO_EMAIL,
            password: parsed.data.password,
            rememberMe: false,
          },
          headers: requestHeaders,
        }),
      catch: (cause) =>
        new UnauthenticatedError({
          message:
            "Wrong password. Use the demo password from the submission email.",
          cause,
        }),
    }),
  );

  if (!result.ok) {
    return { error: result.error };
  }

  redirect("/dashboard");
}
