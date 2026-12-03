import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import ClientPortalDashboard from "../_components/ClientPortalDashboard";

export const dynamic = "force-dynamic";

export default async function AxonClientPortalPage() {
  const supabase = criarClienteServidor();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) redirect("/axon-client/login");

  let { data: profile } = await supabase
    .from("axon_client_clients")
    .select("id,agency_id,name,company_name,email,phone,company_logo_url")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!profile) {
    const { error: claimError } = await supabase.rpc("axon_client_claim_my_invitation");
    if (!claimError) {
      const result = await supabase
        .from("axon_client_clients")
        .select("id,agency_id,name,company_name,email,phone,company_logo_url")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      profile = result.data;
    }
  }

  if (!profile) {
    return (
      <main
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#100C09",
          color: "#FBF6EF",
          fontFamily: "Inter, system-ui, sans-serif"
        }}
      >
        <section
          style={{
            width: "min(100%, 480px)",
            padding: "32px",
            border: "1px solid #45372B",
            borderRadius: "18px",
            background: "#1A1411",
            textAlign: "center"
          }}
        >
          <strong style={{ color: "#16D2A6", letterSpacing: "2px", fontSize: "12px" }}>
            AXON CLIENT
          </strong>
          <h1 style={{ fontSize: "24px", margin: "18px 0 10px" }}>
            Seu acesso está autenticado.
          </h1>
          <p style={{ color: "#A79A8E", lineHeight: 1.7, margin: "0 0 22px" }}>
            Ainda não conseguimos localizar o cadastro da sua empresa. A sessão continua ativa; peça à agência para conferir se o convite foi cadastrado com este mesmo e-mail.
          </p>
          <a
            href="/axon-client/login"
            style={{
              display: "inline-flex",
              minHeight: "44px",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 18px",
              borderRadius: "10px",
              background: "#FF7A18",
              color: "#1B1008",
              fontWeight: 700,
              textDecoration: "none"
            }}
          >
            Voltar ao acesso
          </a>
        </section>
      </main>
    );
  }

  const [agencyResult, campaignResult, deliveryResult, messageResult] = await Promise.all([
    supabase
      .from("axon_client_agencies")
      .select("name")
      .eq("id", profile.agency_id)
      .maybeSingle(),
    supabase
      .from("axon_client_campaigns")
      .select("id,name,description,channel,objective,status,budget,start_date,end_date")
      .eq("client_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("axon_client_deliveries")
      .select("id,title,description,file_url,file_name,approval_status,client_comment,created_at")
      .eq("client_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("axon_client_messages")
      .select("id,body,sender_user_id,sender_type,created_at")
      .eq("client_id", profile.id)
      .order("created_at", { ascending: true })
  ]);

  return (
    <ClientPortalDashboard
      profile={profile}
      agencyName={agencyResult.data?.name || "Axon"}
      userId={user.id}
      campaigns={campaignResult.data || []}
      deliveries={deliveryResult.data || []}
      messages={messageResult.data || []}
    />
  );
}
