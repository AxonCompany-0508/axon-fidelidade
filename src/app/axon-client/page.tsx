import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import AgencyDashboard from "./_components/AgencyDashboard";

export const dynamic = "force-dynamic";

export default async function AxonClientHome() {
  const supabase = await criarClienteServidor();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) redirect("/axon-client/login");

  const { data: membership } = await supabase
    .from("axon_client_agency_members")
    .select("agency_id,role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (membership) {
    const { data: agency } = await supabase
      .from("axon_client_agencies")
      .select("id,name")
      .eq("id", membership.agency_id)
      .maybeSingle();

    if (agency) {
      return (
        <AgencyDashboard
          agencyId={agency.id}
          agencyName={agency.name}
          userId={user.id}
          userName={user.user_metadata?.full_name || user.email || "Equipe Axon"}
          role={membership.role}
        />
      );
    }
  }

  const { data: clientAccess } = await supabase
    .from("axon_client_client_memberships")
    .select("client_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (clientAccess) redirect("/axon-client/portal");

  const { data: legacyClient } = await supabase
    .from("axon_client_clients")
    .select("id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (legacyClient) redirect("/axon-client/portal");
  redirect("/axon-client/login");
}
