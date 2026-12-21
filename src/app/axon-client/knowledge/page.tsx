import { redirect } from "next/navigation";
import { getAxonAgencyContext } from "@/lib/axon-ai/context";
import AxonKnowledgeWorkspace from "../_components/AxonKnowledgeWorkspace";

export const dynamic = "force-dynamic";

export default async function AxonKnowledgePage() {
  const context = await getAxonAgencyContext();
  if (!context.ok) redirect("/axon-client/login");
  return <AxonKnowledgeWorkspace agencyName={context.agencyName} role={context.role} />;
}
