export const DEFAULT_MAX_ATTEMPTS = 5;

export function backoffDelayMs(
  attempt: number,
  baseMs: number,
  maxMs: number,
): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const delay = baseMs * 2 ** (safeAttempt - 1);

  return Math.min(maxMs, delay);
}

export function shouldRetry(input: {
  attempts: number;
  maxAttempts: number;
  retryable: boolean;
}): boolean {
  return input.retryable && input.attempts < input.maxAttempts;
}
