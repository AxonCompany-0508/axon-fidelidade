import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { criarClienteServidor } from "@/lib/supabase/server";
import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase/config";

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

    if (!clientId || !email || !email.includes("@")) {
      return NextResponse.json({ error: "Dados do convite incompletos." }, { status: 400 });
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

    const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!secretKey) {
      return NextResponse.json({
        error: "Falta configurar SUPABASE_SECRET_KEY nas variáveis de ambiente da Vercel."
      }, { status: 500 });
    }

    const adminClient = createClient(SUPABASE_URL, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false
      }
    });

    const redirectTo = `${request.nextUrl.origin}/auth/confirm?next=%2Faxon-client%2Flogin%3Ffirst_access%3D1`;

    const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo
    });

    if (inviteError) {
      const alreadyRegistered =
        inviteError.message.toLowerCase().includes("already") ||
        inviteError.message.toLowerCase().includes("registered");

      return NextResponse.json(
        {
          error: alreadyRegistered
            ? "Este e-mail já possui uma conta no Supabase. O cliente deve entrar pelo login ou usar a recuperação de senha."
            : inviteError.message
        },
        { status: alreadyRegistered ? 409 : 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Não foi possível enviar o convite.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
