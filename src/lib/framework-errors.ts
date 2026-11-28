export function isNextControlFlow(error: unknown): boolean {
  if (!(error instanceof Error) || !("digest" in error)) {
    return false;
  }

  const digest = (error as Error & { digest?: unknown }).digest;

  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") ||
      digest === "NEXT_NOT_FOUND")
  );
}
