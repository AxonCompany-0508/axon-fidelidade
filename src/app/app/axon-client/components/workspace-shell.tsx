"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const navGroups = [
  { title: "WORKSPACE", items: [
    { href: "/axon-client", label: "Visão geral", icon: "grid", exact: true },
    { href: "/axon-client/clientes", label: "Clientes", icon: "users" },
    { href: "/axon-client/projetos", label: "Projetos", icon: "layers" },
    { href: "/axon-client/campanhas", label: "Campanhas", icon: "target" },
    { href: "/axon-client/entregas", label: "Entregas", icon: "send", badge: "4" },
    { href: "/axon-client/atividades", label: "Atividades", icon: "activity" }
  ]},
  { title: "COMUNICAÇÃO", items: [
    { href: "/axon-client/mensagens", label: "Mensagens", icon: "message", badge: "3" },
    { href: "/axon-client/relatorios", label: "Relatórios", icon: "chart" }
  ]},
  { title: "ADMINISTRAÇÃO", items: [
    { href: "/axon-client/equipe", label: "Equipe", icon: "team" },
    { href: "/axon-client/configuracoes", label: "Configurações", icon: "settings" }
  ]}
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<string, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/></>,
    activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/></>,
    chart: <><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/></>,
    team: <><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 1.7Z"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    external: <><path d="M14 3h7v7M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>
  };
  return <svg {...common} aria-hidden="true">{paths[name] || paths.grid}</svg>;
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const standalone = ["/axon-client/portal", "/axon-client/login", "/axon-client/convite", "/axon-client/recuperar-senha"].some(p => pathname.startsWith(p));
  if (standalone) return <>{children}</>;

  const activeLabel = navGroups.flatMap(g => g.items).find(i => i.exact ? pathname === i.href : pathname.startsWith(i.href))?.label || "Visão geral";
  return <div className="ax-app">
    {mobileOpen && <button className="ax-mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Fechar menu" />}
    <aside className={`ax-sidebar ${mobileOpen ? "mobile-open" : ""}`}>
      <Link href="/axon-client" className="ax-brand"><span className="ax-brand-mark">a</span><span className="ax-brand-copy"><strong>axon<span>client</span></strong><small>CLIENT OPERATING SYSTEM</small></span></Link>
      <button className="ax-workspace-switch"><span className="ax-workspace-avatar">A</span><span className="ax-workspace-meta"><strong>Axon Agência</strong><small>Workspace principal</small></span><Icon name="chevron" size={15}/></button>
      <nav className="ax-navigation">{navGroups.map(group=><div className="ax-nav-group" key={group.title}><span className="ax-nav-caption">{group.title}</span>{group.items.map(item=>{const active=item.exact?pathname===item.href:pathname.startsWith(item.href);return <Link key={item.href} href={item.href} onClick={()=>setMobileOpen(false)} className={`ax-nav-link ${active?"active":""}`}><Icon name={item.icon}/><span>{item.label}</span>{item.badge&&<span className="ax-nav-badge">{item.badge}</span>}</Link>})}</div>)}</nav>
      <div className="ax-sidebar-bottom"><Link href="/axon-client/portal" className="ax-portal-link"><Icon name="external" size={16}/> Visualizar portal do cliente</Link><div className="ax-user-card"><span className="ax-user-avatar">GC</span><span className="ax-user-meta"><strong>Gabriel Camargo</strong><small>Proprietário</small></span><button className="ax-icon-button" aria-label="Opções">···</button></div></div>
    </aside>
    <div className="ax-main"><header className="ax-topbar"><div className="ax-topbar-left"><button className="ax-mobile-menu" onClick={()=>setMobileOpen(true)} aria-label="Abrir menu">☰</button><div className="ax-breadcrumb"><span>Axon Client</span><b>/</b><strong>{activeLabel}</strong></div></div><div className="ax-topbar-actions"><span className="ax-demo-pill"><i/> AMBIENTE DE DEMONSTRAÇÃO</span><button className="ax-icon-button ax-notification" aria-label="Notificações"><Icon name="bell"/><i/></button><span className="ax-top-user">GC</span></div></header><main className="ax-content">{children}</main><footer className="ax-footer"><span>AXON CLIENT <b>·</b> CLIENT OPERATING SYSTEM</span><span>Prévia visual · Dados demonstrativos</span></footer></div>
  </div>;
}
