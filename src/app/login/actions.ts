"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/lib/auth";

export type LoginState = {
  error: string | null;
};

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
    return { error: "Enter the demo password." };
  }

  try {
    await auth.api.signInEmail({
      body: {
        email: process.env.DEMO_EMAIL ?? "demo@perito.pt",
        password: parsed.data.password,
        rememberMe: false,
      },
      headers: await headers(),
    });
  } catch {
    return {
      error: "Wrong password. Use the demo password from the submission email.",
    };
  }

  redirect("/dashboard");
}
