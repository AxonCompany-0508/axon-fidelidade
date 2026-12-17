import { ClientPortalSection } from "../../components/axon-views";

const allowed = ["projetos", "entregas", "mensagens", "perfil"];

export default async function PortalSection({ params }: { params: Promise<{ section: string }> }) {
  const { section: requestedSection } = await params;
  const section = allowed.includes(requestedSection) ? requestedSection : "not-found";
  return <ClientPortalSection section={section} />;
}
