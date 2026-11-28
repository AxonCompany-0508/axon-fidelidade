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

  if (!profile) redirect("/axon-client/login");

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
