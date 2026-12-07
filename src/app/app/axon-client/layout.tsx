import type { Metadata } from "next";
import "./axon-client.css";
import "./mobile-polish.css";
import { WorkspaceShell } from "./components/workspace-shell";

export const metadata: Metadata = {
  title: "Axon Client | Gestão de clientes",
  description: "Central de gestão de clientes, projetos, campanhas e entregas da Axon."
};

export default function AxonClientLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
