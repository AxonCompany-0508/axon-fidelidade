-- Minimal Supabase-compatible schema for isolated PostgreSQL integration tests.
-- This database exists only inside the GitHub Actions job.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$roles$;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;

CREATE TABLE public.axon_client_agencies (
  id uuid PRIMARY KEY
);

CREATE TABLE public.axon_client_clients (
  id uuid PRIMARY KEY,
  agency_id uuid NOT NULL REFERENCES public.axon_client_agencies(id) ON DELETE CASCADE,
  name text NOT NULL,
  company_name text,
  CONSTRAINT axon_client_clients_id_agency_id_key UNIQUE (id, agency_id)
);

CREATE TABLE public.axon_client_agency_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.axon_client_agencies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL,
  CONSTRAINT axon_client_agency_members_agency_id_user_id_key UNIQUE (agency_id, user_id)
);

CREATE TABLE public.axon_client_client_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.axon_client_clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  access_level text NOT NULL,
  CONSTRAINT axon_client_client_memberships_client_user_key UNIQUE (client_id, user_id)
);

-- Match the production authorization helpers so the integration test exercises
-- the same agency/client membership decisions as the real project.
CREATE OR REPLACE FUNCTION public.axon_client_is_member(p_agency_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.axon_client_agency_members m
    WHERE m.agency_id = p_agency_id
      AND m.user_id = (SELECT auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION public.axon_client_is_client(p_client_id uuid, p_agency_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.axon_client_client_memberships m
    JOIN public.axon_client_clients c ON c.id = m.client_id
    WHERE m.client_id = p_client_id
      AND m.user_id = (SELECT auth.uid())
      AND c.agency_id = p_agency_id
  );
$function$;

CREATE OR REPLACE FUNCTION public.axon_client_is_admin(p_agency_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.axon_client_agency_members m
    WHERE m.agency_id = p_agency_id
      AND m.user_id = (SELECT auth.uid())
      AND m.role IN ('owner', 'admin')
  );
$function$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
