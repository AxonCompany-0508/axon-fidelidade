import { SectionView } from "../components/axon-views";

const allowed = ["clientes", "projetos", "campanhas", "entregas", "atividades", "mensagens", "relatorios", "equipe", "configuracoes"];

export default function AxonClientSection({ params }: { params: { section: string } }) {
  const section = allowed.includes(params.section) ? params.section : "not-found";
  return <SectionView section={section} />;
}
