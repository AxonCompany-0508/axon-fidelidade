import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP_ORIGIN = "https://axon-clientes.vercel.app";
const TTL_HOURS = 48;

const admin = createClient(URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function digest(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(hash));
}

async function getUser(request: Request) {
  const auth = request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const jwt = auth.slice(7).trim();
  if (!jwt) return null;

  const client = createClient(URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(jwt);
  return error ? null : data.user;
}

async function findInvite(tokenValue: unknown) {
  if (typeof tokenValue !== "string" || tokenValue.length < 30 || tokenValue.length > 128) return null;
  const tokenHash = await digest(tokenValue);

  const { data: invite, error: inviteError } = await admin
    .from("axon_client_portal_invites")
    .select("id,client_id,agency_id,email,expires_at,used_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (inviteError || !invite || invite.used_at || new Date(invite.expires_at).getTime() <= Date.now()) {
    return null;
  }

  const { data: client, error: clientError } = await admin
    .from("axon_client_clients")
    .select("id,agency_id,name,company_name,email,user_id,status")
    .eq("id", invite.client_id)
    .eq("agency_id", invite.agency_id)
    .maybeSingle();

  if (clientError || !client || !client.email || client.user_id) return null;
  if (client.email.trim().toLowerCase() !== invite.email.trim().toLowerCase()) return null;
  return { invite, client, tokenHash };
}

async function consume(tokenHash: string, userId: string) {
  const { data, error } = await admin.rpc("axon_client_consume_portal_invite", {
    p_token_hash: tokenHash,
    p_user_id: userId,
  });
  if (error || !data) throw new Error(error?.message || "Não foi possível concluir a ativação.");
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return respond({ ok: false, code: "method_not_allowed" }, 405);

  try {
    if (!URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
      return respond({ ok: false, code: "server_configuration" }, 500);
    }

    const body = await request.json();
    const action = body?.action;

    if (action === "issue") {
      const user = await getUser(request);
      if (!user) return respond({ ok: false, code: "not_authenticated" }, 401);

      const clientId = typeof body.client_id === "string" ? body.client_id : "";
      if (!clientId) return respond({ ok: false, code: "invalid_client" }, 400);

      const { data: client, error: clientError } = await admin
        .from("axon_client_clients")
        .select("id,agency_id,name,company_name,email,user_id,status")
        .eq("id", clientId)
        .maybeSingle();

      if (clientError || !client) return respond({ ok: false, code: "client_not_found" }, 404);

      const { data: membership, error: membershipError } = await admin
        .from("axon_client_agency_members")
        .select("id")
        .eq("agency_id", client.agency_id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (membershipError || !membership) return respond({ ok: false, code: "not_authorized" }, 403);

      const email = (client.email || "").trim().toLowerCase();
      if (!email) return respond({ ok: false, code: "missing_email" }, 400);
      if (client.user_id) return respond({ ok: false, code: "already_linked" }, 409);
      if (client.status !== "active") return respond({ ok: false, code: "client_inactive" }, 400);

      const raw = crypto.getRandomValues(new Uint8Array(32));
      const token = base64Url(raw);
      const tokenHash = await digest(token);
      const expiresAt = new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000).toISOString();

      // A newer invitation revokes every older unused invitation for this client.
      const { error: revokeError } = await admin
        .from("axon_client_portal_invites")
        .update({ expires_at: new Date().toISOString() })
        .eq("client_id", clientId)
        .is("used_at", null);
      if (revokeError) throw revokeError;

      const { error: insertError } = await admin.from("axon_client_portal_invites").insert({
        client_id: client.id,
        agency_id: client.agency_id,
        email,
        token_hash: tokenHash,
        created_by: user.id,
        expires_at: expiresAt,
      });
      if (insertError) throw insertError;

      return respond({
        ok: true,
        link: `${APP_ORIGIN}/axon-client/login?invite=${encodeURIComponent(token)}`,
        email,
        company_name: client.company_name || client.name,
        expires_at: expiresAt,
      });
    }

    if (action === "preview") {
      const loaded = await findInvite(body?.token);
      if (!loaded) return respond({ ok: false, code: "invalid_invite" });
      return respond({
        ok: true,
        email: loaded.invite.email,
        company_name: loaded.client.company_name || loaded.client.name,
        expires_at: loaded.invite.expires_at,
      });
    }

    if (action === "activate") {
      const password = typeof body?.password === "string" ? body.password : "";
      if (password.length < 8) return respond({ ok: false, code: "weak_password" });

      const loaded = await findInvite(body?.token);
      if (!loaded) return respond({ ok: false, code: "invalid_invite" });

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: loaded.invite.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: loaded.client.name },
      });

      if (createError) {
        if (/already|registered|exists/i.test(createError.message)) {
          return respond({ ok: false, code: "account_exists", email: loaded.invite.email });
        }
        return respond({ ok: false, code: "create_user_failed", message: createError.message }, 400);
      }

      try {
        await consume(loaded.tokenHash, created.user.id);
      } catch (error) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw error;
      }

      return respond({ ok: true, email: loaded.invite.email });
    }

    if (action === "accept") {
      const user = await getUser(request);
      if (!user?.email) return respond({ ok: false, code: "not_authenticated" }, 401);

      const loaded = await findInvite(body?.token);
      if (!loaded) return respond({ ok: false, code: "invalid_invite" });

      if (user.email.trim().toLowerCase() !== loaded.invite.email.trim().toLowerCase()) {
        return respond({ ok: false, code: "email_mismatch" }, 403);
      }
      if (!user.email_confirmed_at) return respond({ ok: false, code: "email_not_confirmed" }, 403);

      await consume(loaded.tokenHash, user.id);
      return respond({ ok: true, email: loaded.invite.email });
    }

    return respond({ ok: false, code: "invalid_action" }, 400);
  } catch (error) {
    return respond({
      ok: false,
      code: "internal_error",
      message: error instanceof Error ? error.message : "Erro interno ao processar o convite.",
    }, 500);
  }
});
