import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { criarClienteServidor } from "@/lib/supabase/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: "Origem da solicitação não permitida." }, { status: 403 });
    }

    const sessionClient = criarClienteServidor();
    const { data: authData, error: authError } = await sessionClient.auth.getUser();

    if (authError || !authData.user) {
      return NextResponse.json({ error: "Sua sessão expirou. Entre novamente." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const clientId = typeof body?.clientId === "string" ? body.clientId : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";

    if (!clientId || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Dados do convite incompletos ou e-mail inválido." }, { status: 400 });
    }

    const { data: client, error: clientError } = await sessionClient
      .from("axon_client_clients")
      .select("id,agency_id,email")
      .eq("id", clientId)
      .maybeSingle();

    if (clientError) {
      return NextResponse.json({ error: clientError.message }, { status: 400 });
    }

    if (!client || (client.email || "").trim().toLowerCase() !== email) {
      return NextResponse.json({ error: "Cadastro do cliente não encontrado para este e-mail." }, { status: 404 });
    }

    const { data: membership, error: membershipError } = await sessionClient
      .from("axon_client_agency_members")
      .select("agency_id")
      .eq("agency_id", client.agency_id)
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (membershipError) {
      return NextResponse.json({ error: membershipError.message }, { status: 400 });
    }

    if (!membership) {
      return NextResponse.json({ error: "Você não tem permissão para enviar convites por esta agência." }, { status: 403 });
    }

    // Use the publishable key: sending an OTP does not require the Auth Admin API.
    // The email template must use TokenHash so the recipient can confirm on another device.
    const emailClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        flowType: "implicit",
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false
      }
    });

    const { error: inviteError } = await emailClient.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        data: fullName ? { full_name: fullName } : undefined,
        emailRedirectTo: `${request.nextUrl.origin}/axon-client/login?first_access=1`
      }
    });

    if (inviteError) {
      return NextResponse.json({ error: inviteError.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Não foi possível enviar o convite.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
