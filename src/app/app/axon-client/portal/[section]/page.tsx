import { ClientPortalSection } from "../../components/axon-views";

const allowed = ["projetos", "entregas", "mensagens", "perfil"];

export default function PortalSection({ params }: { params: { section: string } }) {
  const section = allowed.includes(params.section) ? params.section : "not-found";
  return <ClientPortalSection section={section} />;
}
