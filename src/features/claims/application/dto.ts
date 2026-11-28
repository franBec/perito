import type { ClaimState } from "../domain/claim";

export type ClaimDetailClient = {
  name: string;
  email: string;
  phone: string;
};

export type ClaimDetailPolicy = {
  insurer: string;
  policyNumber: string;
  plate: string;
  franquiaCents: number;
};

export type ClaimDetail = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  summary: string | null;
  client: ClaimDetailClient | null;
  policy: ClaimDetailPolicy | null;
};
