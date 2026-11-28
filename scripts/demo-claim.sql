insert into clients (
  id,
  name,
  email,
  phone,
  nif,
  notes,
  created_at,
  updated_at
)
values (
  '11111111-1111-4111-8111-111111111111',
  'Marta Silva',
  'marta.silva@example.test',
  '+351 900 000 001',
  '999999990',
  'Synthetic demo client. No real personal data.',
  now(),
  now()
)
on conflict (id) do update set
  name = excluded.name,
  email = excluded.email,
  phone = excluded.phone,
  nif = excluded.nif,
  notes = excluded.notes,
  updated_at = now();

insert into policies (
  id,
  client_id,
  insurer,
  policy_number,
  plate,
  franquia_cents,
  starts_on,
  ends_on,
  coverage,
  created_at,
  updated_at
)
values (
  '22222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111',
  'Atlântica Seguros',
  'AP-2024-88421',
  'AA-12-BB',
  30000,
  '2025-01-01',
  '2027-12-31',
  '{}'::jsonb,
  now(),
  now()
)
on conflict (id) do update set
  client_id = excluded.client_id,
  insurer = excluded.insurer,
  policy_number = excluded.policy_number,
  plate = excluded.plate,
  franquia_cents = excluded.franquia_cents,
  starts_on = excluded.starts_on,
  ends_on = excluded.ends_on,
  coverage = excluded.coverage,
  updated_at = now();

insert into claims (
  id,
  client_id,
  policy_id,
  state,
  claim_type,
  summary,
  version,
  attempts,
  created_at,
  updated_at
)
values (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  'RECEIVED'::claim_state,
  'AUTO_COLLISION'::claim_type,
  'Collision in a car park. Front bumper damaged.',
  1,
  0,
  now(),
  now()
)
on conflict (id) do update set
  client_id = excluded.client_id,
  policy_id = excluded.policy_id,
  state = excluded.state,
  claim_type = excluded.claim_type,
  summary = excluded.summary,
  version = excluded.version,
  attempts = excluded.attempts,
  updated_at = now();

insert into case_events (
  id,
  claim_id,
  actor,
  type,
  payload,
  created_at
)
values (
  '44444444-4444-4444-8444-444444444444',
  '33333333-3333-4333-8333-333333333333',
  'seed',
  'CLAIM_RECEIVED',
  '{"state":"RECEIVED"}'::jsonb,
  now()
)
on conflict (id) do nothing;
