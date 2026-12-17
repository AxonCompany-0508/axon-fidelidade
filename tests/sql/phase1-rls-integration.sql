-- Runtime RLS and tenant-isolation checks for the Phase 1 task module.
-- Run after phase1-bootstrap.sql and the task migration.

INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('30000000-0000-4000-8000-000000000001', '{"full_name":"Gabriel Camargo"}'::jsonb),
  ('30000000-0000-4000-8000-000000000002', '{"full_name":"Cliente A"}'::jsonb),
  ('30000000-0000-4000-8000-000000000003', '{"full_name":"Cliente B"}'::jsonb),
  ('30000000-0000-4000-8000-000000000004', '{"full_name":"Cliente C"}'::jsonb),
  ('30000000-0000-4000-8000-000000000005', '{"full_name":"Usuário sem vínculo"}'::jsonb),
  ('30000000-0000-4000-8000-000000000006', '{"full_name":"Marina Costa"}'::jsonb);

INSERT INTO public.axon_client_agencies (id) VALUES
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

INSERT INTO public.axon_client_clients (id, agency_id, name, company_name) VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Cliente A', 'Empresa A'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Cliente B', 'Empresa B'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Cliente C', 'Empresa C');

INSERT INTO public.axon_client_agency_members (agency_id, user_id, role) VALUES
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'owner'),
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000006', 'manager');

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

-- Agency member directory is scoped to the requested agency.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', false);
DO $agency_member_directory$
DECLARE
  v_count integer;
  v_name text;
  v_role text;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.axon_client_list_agency_members('10000000-0000-4000-8000-000000000001');
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Agency A should list exactly two members; got %', v_count;
  END IF;

  SELECT display_name, role INTO v_name, v_role
  FROM public.axon_client_list_agency_members('10000000-0000-4000-8000-000000000001')
  WHERE user_id = '30000000-0000-4000-8000-000000000006';
  IF v_name <> 'Marina Costa' OR v_role <> 'manager' THEN
    RAISE EXCEPTION 'Agency member directory did not return the expected name and role';
  END IF;
END
$agency_member_directory$;
RESET ROLE;

-- A client cannot enumerate the agency team.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000002', false);
DO $client_cannot_list_team$
BEGIN
  BEGIN
    PERFORM * FROM public.axon_client_list_agency_members('10000000-0000-4000-8000-000000000001');
  EXCEPTION WHEN insufficient_privilege THEN
    RETURN;
  END;
  RAISE EXCEPTION 'Client user unexpectedly listed the agency team';
END
$client_cannot_list_team$;
RESET ROLE;

-- A task cannot be assigned to a user outside the agency.
DO $assignee_tenant_fk$
DECLARE
  v_rejected boolean := false;
  v_assignee uuid;
  v_agency uuid;
BEGIN
  BEGIN
    INSERT INTO public.axon_client_tasks (agency_id, client_id, title, assigned_to, created_by)
    VALUES (
      '10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001',
      'Atribuição de outra agência deve falhar',
      '30000000-0000-4000-8000-000000000004',
      '30000000-0000-4000-8000-000000000001'
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Cross-agency task assignment unexpectedly succeeded';
  END IF;

  INSERT INTO public.axon_client_tasks (agency_id, client_id, title, assigned_to, created_by)
  VALUES (
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Tarefa atribuída à Marina',
    '30000000-0000-4000-8000-000000000006',
    '30000000-0000-4000-8000-000000000001'
  );

  DELETE FROM public.axon_client_agency_members
  WHERE agency_id = '10000000-0000-4000-8000-000000000001'
    AND user_id = '30000000-0000-4000-8000-000000000006';

  SELECT assigned_to, agency_id INTO v_assignee, v_agency
  FROM public.axon_client_tasks
  WHERE title = 'Tarefa atribuída à Marina';
  IF v_assignee IS NOT NULL THEN
    RAISE EXCEPTION 'Removing an agency member should clear the task assignee';
  END IF;
  IF v_agency <> '10000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'Removing an assignee unexpectedly changed the task agency';
  END IF;
END
$assignee_tenant_fk$;

SELECT 'Phase 1 and Phase 2 task integration checks passed' AS result;
