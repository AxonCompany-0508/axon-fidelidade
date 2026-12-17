import { SectionView } from "../components/axon-views";

const allowed = ["clientes", "projetos", "campanhas", "entregas", "atividades", "mensagens", "relatorios", "equipe", "configuracoes"];

export default async function AxonClientSection({ params }: { params: Promise<{ section: string }> }) {
  const { section: requestedSection } = await params;
  const section = allowed.includes(requestedSection) ? requestedSection : "not-found";
  return <SectionView section={section} />;
}
