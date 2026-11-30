export declare function caseEventHash(input: {
  claimId: string;
  seq: number;
  id: string;
  actor: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  prevHash: string | null;
}): string;
