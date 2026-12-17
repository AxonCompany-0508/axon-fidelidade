-- Runtime RLS and tenant-isolation checks for the Phase 1 task module.
-- Run after phase1-bootstrap.sql and the task migration.

INSERT INTO auth.users (id) VALUES
  ('30000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000005');

INSERT INTO public.axon_client_agencies (id) VALUES
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

INSERT INTO public.axon_client_clients (id, agency_id, name, company_name) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Cliente A', 'Empresa A'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Cliente B', 'Empresa B'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Cliente C', 'Empresa C');

INSERT INTO public.axon_client_agency_members (agency_id, user_id, role) VALUES
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'owner');

INSERT INTO public.axon_client_client_memberships (client_id, user_id, access_level) VALUES
  ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'client'),
  ('20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'client'),
  ('20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', 'client');

INSERT INTO public.axon_client_tasks
  (id, agency_id, client_id, title, visibility, created_by)
VALUES
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Tarefa interna A', 'internal', '30000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Tarefa compartilhada A', 'client', '30000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Tarefa compartilhada B', 'client', '30000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Tarefa compartilhada C', 'client', '30000000-0000-4000-8000-000000000001');

-- Agency members can see all tasks in their own agency, but not another agency.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', false);
DO $agency_access$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.axon_client_tasks;
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Agency member should see 3 tasks in agency A; got %', v_count;
  END IF;

  INSERT INTO public.axon_client_tasks (agency_id, client_id, title, created_by)
  VALUES (
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Tarefa criada pela agência',
    '30000000-0000-4000-8000-000000000001'
  );

  SELECT count(*) INTO v_count
  FROM public.axon_client_tasks
  WHERE title = 'Tarefa criada pela agência';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Agency member should be able to create a task';
  END IF;
END
$agency_access$;
RESET ROLE;

-- A user linked to Client A sees only Client A's shared task, never internal
-- tasks or tasks belonging to another company in the same agency.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000002', false);
DO $client_read$
DECLARE
  v_count integer;
  v_wrong_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.axon_client_tasks;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Client A should see exactly 1 shared task; got %', v_count;
  END IF;

  SELECT count(*) INTO v_wrong_count
  FROM public.axon_client_tasks
  WHERE id IN (
    '40000000-0000-4000-8000-000000000001',
    '40000000-0000-4000-8000-000000000003',
    '40000000-0000-4000-8000-000000000004'
  );
  IF v_wrong_count <> 0 THEN
    RAISE EXCEPTION 'Client A can see an internal or other-tenant task';
  END IF;
END
$client_read$;

-- Client users must update progress through the restricted RPC, not by
-- directly changing table rows.
DO $client_direct_update$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.axon_client_tasks
  SET title = 'Alteração indevida pelo cliente'
  WHERE id = '40000000-0000-4000-8000-000000000002';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'Client user directly updated a task row';
  END IF;
END
$client_direct_update$;

SELECT public.axon_client_update_my_task_status(
  '40000000-0000-4000-8000-000000000002',
  'done'
);

-- A client cannot update a task belonging to a different company.
DO $client_cross_tenant_rpc$
BEGIN
  BEGIN
    PERFORM public.axon_client_update_my_task_status(
      '40000000-0000-4000-8000-000000000003',
      'done'
    );
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Tarefa não encontrada ou sem permissão para atualizar.' THEN
      RETURN;
    END IF;
    RAISE;
  END;

  RAISE EXCEPTION 'Client A updated a task belonging to Client B';
END
$client_cross_tenant_rpc$;

-- Invalid client-facing states must be rejected.
DO $client_invalid_status$
BEGIN
  BEGIN
    PERFORM public.axon_client_update_my_task_status(
      '40000000-0000-4000-8000-000000000002',
      'cancelled'
    );
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Status de tarefa inválido.' THEN
      RETURN;
    END IF;
    RAISE;
  END;

  RAISE EXCEPTION 'Client-facing RPC accepted a forbidden status';
END
$client_invalid_status$;
RESET ROLE;

-- A user with no agency or client membership must see no task rows.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000005', false);
DO $unrelated_user$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.axon_client_tasks;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'An unrelated user should see no task rows; got %', v_count;
  END IF;
END
$unrelated_user$;
RESET ROLE;

-- Verify the allowed RPC update persisted and the blocked direct update did not.
DO $final_state$
DECLARE
  v_status text;
  v_title text;
BEGIN
  SELECT status, title INTO v_status, v_title
  FROM public.axon_client_tasks
  WHERE id = '40000000-0000-4000-8000-000000000002';

  IF v_status <> 'done' THEN
    RAISE EXCEPTION 'Client RPC status update did not persist';
  END IF;
  IF v_title <> 'Tarefa compartilhada A' THEN
    RAISE EXCEPTION 'Direct client table update unexpectedly changed the task title';
  END IF;
END
$final_state$;

-- The composite foreign key must reject linking a Client C row to Agency A.
DO $tenant_foreign_key$
BEGIN
  BEGIN
    INSERT INTO public.axon_client_tasks (agency_id, client_id, title, created_by)
    VALUES (
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000003',
      'Vínculo entre agências inválido',
      '30000000-0000-4000-8000-000000000001'
    );
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN;
  END;

  RAISE EXCEPTION 'Composite foreign key accepted a cross-agency client';
END
$tenant_foreign_key$;

SELECT 'Phase 1 task RLS integration checks passed' AS result;
