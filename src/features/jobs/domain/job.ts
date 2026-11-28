export const JOB_STATUSES = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "DEAD",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type Job = {
  id: string;
  claimId: string | null;
  step: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  runAfter: Date;
  leaseUntil: Date | null;
  lockedBy: string | null;
  idempotencyKey: string;
  lastError: string | null;
  result: unknown;
};
