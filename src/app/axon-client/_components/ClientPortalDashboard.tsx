"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { criarCliente } from "@/lib/supabase/client";
import AxonClientBrand from "./Brand";
import NotificationCenter from "./NotificationCenter";
import { dispatchAxonClientNotification } from "@/lib/axon-client-notifications";
import { agencyStyles } from "./AgencyDashboard";
import "./client-portal-dashboard.css";

type ClientProfile = { id: string; agency_id: string; name: string; company_name: string | null; email: string | null; phone: string | null; company_logo_url: string | null };
type Campaign = { id: string; name: string; description?: string | null; channel: string | null; objective: string | null; status: string; budget: number | null; start_date: string | null; end_date: string | null };
type Delivery = { id: string; title: string; description: string | null; file_url: string | null; file_name: string | null; approval_status: string; client_comment: string | null; created_at: string };
type Message = { id: string; body: string; sender_user_id: string | null; sender_type: string; created_at: string };
type Snapshot = { id: string; campaign_id: string | null; source: string; period_start: string; period_end: string; spend: number; impressions: number; reach: number; clicks: number; leads: number; conversions: number; conversion_value: number | null; currency: string; notes: string | null; created_at: string };
type Goal = { id: string; name: string; metric_key: string; target_value: number; period_start: string; period_end: string; notes: string | null; is_active: boolean };
type Tab = "overview" | "performance" | "campaigns" | "deliveries" | "messages";
type Period = "7" | "10" | "15" | "20" | "30" | "60" | "90" | "365" | "current_month" | "previous_month";
const tabIcons: Record<Tab, string> = { overview: "⌂", performance: "↗", campaigns: "◈", deliveries: "▣", messages: "✉" };

const clientWorkspaceStyles = `
/* AXON CLIENT — client workspace visual system */
.axon-client-portal{
  --client-bg:#0d0b09;--client-surface:#15110e;--client-raised:#1c1611;--client-line:rgba(226,190,158,.14);
  --client-text:#faf5ef;--client-muted:#ad9f92;--client-accent:#e99a55;--client-green:#75d2b5;
  min-height:100svh;background:radial-gradient(ellipse at 56% -24rem,rgba(199,119,65,.16),transparent 48rem),var(--client-bg);
  color:var(--client-text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
}
.axon-client-portal *{box-sizing:border-box}
.axon-client-portal .agency-sidebar{width:258px;flex-basis:258px;padding:27px 17px 18px;background:linear-gradient(180deg,#15100d 0%,#110e0c 100%);border-right:1px solid var(--client-line)}
.axon-client-portal .agency-sidebar>.axon-brand-lockup{padding:0 8px}
.axon-client-portal .axon-brand-type strong{font-size:20px;letter-spacing:-.7px}
.axon-client-portal .agency-switcher{margin:30px 0 25px;padding:11px;border-color:var(--client-line);background:linear-gradient(145deg,#211912,#17120e)}
.axon-client-portal .agency-switcher b{font-size:12px}
.axon-client-portal .agency-switcher small,.axon-client-portal .agency-profile small{font-size:10px}
.axon-client-portal .agency-avatar,.axon-client-portal .profile-avatar{background:linear-gradient(145deg,#55351f,#2e2017);color:#ffd0a5}
.axon-client-portal .agency-nav-label{font-size:9px;letter-spacing:1.4px}
.axon-client-portal .agency-nav{gap:5px}
.axon-client-portal .agency-nav button{height:45px;border-radius:10px;color:#c8b9ab;font-size:12px;transition:background .18s,border-color .18s,color .18s}
.axon-client-portal .agency-nav button>span{width:24px;font-size:16px;color:#b69a80}
.axon-client-portal .agency-nav button:hover{background:rgba(255,255,255,.035);border-color:rgba(226,190,158,.1);color:#fff}
.axon-client-portal .agency-nav button.active{background:linear-gradient(100deg,rgba(220,139,80,.19),rgba(220,139,80,.07));border-color:rgba(226,158,111,.23);color:#fff4e9;box-shadow:inset 3px 0 0 #e99a55}
.axon-client-portal .agency-nav button.active>span{color:#ffc08d}
.axon-client-portal .agency-nav button em{margin-left:auto;min-width:20px;padding:3px 6px;border-radius:20px;background:#e99a55;color:#25170f;font-size:10px;font-style:normal;font-weight:800;text-align:center}
.axon-client-portal .agency-sidebar-bottom{margin-top:auto}
.axon-client-portal .agency-profile{padding:12px 4px 14px;border-top:1px solid var(--client-line)}
.axon-client-portal .agency-profile b{font-size:11px}
.axon-client-portal .agency-logout{width:100%;min-height:39px;padding:0 10px;border:1px solid var(--client-line);border-radius:9px;background:rgba(255,255,255,.025);color:#c7b8aa;font-size:11px;text-align:left;cursor:pointer}
.axon-client-portal .agency-logout:hover{border-color:rgba(226,158,111,.3);color:#fff}
.axon-client-portal .agency-main{min-width:0;flex:1}
.axon-client-portal .agency-topbar{height:67px;padding:0 clamp(22px,3.2vw,48px);background:rgba(14,11,9,.88);border-bottom:1px solid var(--client-line);backdrop-filter:blur(20px)}
.axon-client-portal .agency-breadcrumb{font-size:11px;color:#9f9184}
.axon-client-portal .agency-breadcrumb strong{color:#f4e9dd;font-weight:650}
.axon-client-portal .secure-indicator{font-size:10px;color:#a99d91}
.axon-client-portal .secure-indicator i{background:var(--client-green);box-shadow:0 0 12px rgba(117,210,181,.45)}
.axon-client-portal .topbar-initials{width:34px;height:34px;border:1px solid rgba(226,158,111,.22);background:#332318;color:#ffd0a5;font-size:10px}
.axon-client-portal .agency-content{max-width:1540px;padding:34px clamp(20px,3.2vw,48px) 30px}
.axon-client-portal .agency-heading{margin-bottom:24px;align-items:flex-start}
.axon-client-portal .agency-heading h1{font-size:clamp(28px,2.65vw,36px);letter-spacing:-1.15px;margin:8px 0 7px}
.axon-client-portal .agency-heading p{font-size:13px;color:#ac9e91;line-height:1.6}
.axon-client-portal .axon-eyebrow{font-size:9px;letter-spacing:1.55px;color:#e7a16b}
.axon-client-portal .axon-notice,.axon-client-portal .axon-error{margin-bottom:16px}
.axon-client-portal .axon-client-welcome{position:relative;isolation:isolate;display:grid;grid-template-columns:minmax(0,1fr) minmax(230px,.42fr);align-items:center;gap:26px;overflow:hidden;margin:0 0 25px;padding:27px 30px;border:1px solid rgba(225,157,103,.25);border-radius:19px;background:radial-gradient(ellipse at 88% 0%,rgba(224,137,76,.2),transparent 42%),linear-gradient(112deg,#241910 0%,#1a130e 58%,#17110d 100%);box-shadow:0 18px 45px rgba(0,0,0,.18),inset 0 1px rgba(255,255,255,.04)}
.axon-client-portal .axon-client-welcome:after{content:"";position:absolute;z-index:-1;right:15%;top:-95px;width:280px;height:280px;border:1px solid rgba(231,163,111,.11);border-radius:50%;box-shadow:0 0 0 28px rgba(231,163,111,.025),0 0 0 58px rgba(231,163,111,.018)}
.axon-client-portal .axon-client-welcome-copy{display:flex;align-items:center;gap:19px;min-width:0}
.axon-client-portal .axon-client-welcome-logo{width:64px;height:64px;flex:0 0 64px;display:grid;place-items:center;overflow:hidden;border:1px solid rgba(231,163,111,.28);border-radius:17px;background:linear-gradient(145deg,#50331f,#251a12);color:#ffd0a5;font:800 24px "Bricolage Grotesque",Inter,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.2)}
.axon-client-portal .axon-client-welcome-logo img{width:100%;height:100%;object-fit:contain;padding:5px}
.axon-client-portal .axon-client-welcome-copy h2{margin:7px 0 6px;color:#fff7ef;font:800 clamp(22px,2.3vw,29px)/1.14 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.8px}
.axon-client-portal .axon-client-welcome-copy p{max-width:620px;margin:0;color:#c7b6a6;font-size:12px;line-height:1.65}
.axon-client-portal .axon-client-welcome-status{display:grid;gap:7px;justify-items:start;align-content:center;padding:15px 17px;border:1px solid rgba(231,163,111,.17);border-radius:13px;background:rgba(9,7,5,.24)}
.axon-client-portal .axon-client-welcome-status>span{color:#bdab99;font-size:9px;font-weight:800;letter-spacing:1.1px}
.axon-client-portal .axon-client-welcome-status strong{color:#fff4e9;font:750 17px "Bricolage Grotesque",Inter,sans-serif}
.axon-client-portal .axon-client-welcome-status small{color:#b9a99a;font-size:10px;line-height:1.5}
.axon-client-portal .axon-client-welcome-status button{margin-top:3px;padding:0;border:0;background:none;color:#f2b27f;font-size:10px;font-weight:800;cursor:pointer}
.axon-client-portal .cp-toolbar{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:0 0 15px}
.axon-client-portal .cp-toolbar h2{margin:5px 0 4px;color:#fff6ed;font:750 20px "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.45px}
.axon-client-portal .cp-toolbar p{margin:0;color:#a99b8e;font-size:11px;line-height:1.5}
.axon-client-portal .cp-toolbar label{display:flex;align-items:center;gap:10px;color:#c8b9ab;font-size:10px;font-weight:700}
.axon-client-portal .cp-toolbar select{height:40px;min-width:155px;padding:0 11px;border:1px solid var(--client-line);border-radius:9px;background:#17120e;color:#f6e9dd;font:600 11px Inter,system-ui,sans-serif;outline:none}
.axon-client-portal .cp-toolbar select:focus{border-color:#d98d56}
.axon-client-portal .cp-metrics-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:0 0 18px}
.axon-client-portal .cp-metric{position:relative;min-width:0;min-height:132px;padding:17px 18px;border:1px solid var(--client-line);border-radius:14px;background:linear-gradient(145deg,#1b1511,#15100d);box-shadow:0 8px 22px rgba(0,0,0,.12);transition:transform .18s,border-color .18s}
.axon-client-portal .cp-metric:hover{transform:translateY(-2px);border-color:rgba(225,157,103,.28)}
.axon-client-portal .cp-metric-top{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#b9aa9b;font-size:10px;font-weight:700}
.axon-client-portal .cp-metric-top i{width:27px;height:27px;display:grid;place-items:center;border:1px solid rgba(231,163,111,.15);border-radius:8px;background:rgba(226,148,89,.09);color:#f0b17e;font-size:10px;font-style:normal;font-weight:800}
.axon-client-portal .cp-metric>strong{display:block;margin:13px 0 4px;color:#fff8f1;font:800 clamp(22px,2.1vw,28px)/1.08 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.75px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.axon-client-portal .cp-metric>small{display:block;color:#94877c;font-size:9px;line-height:1.45}
.axon-client-portal .cp-metric>em{display:block;margin-top:7px;font-size:9px;font-style:normal;font-weight:750}
.axon-client-portal .cp-metric>em.positive{color:#78d1b4}.axon-client-portal .cp-metric>em.negative{color:#e69a87}
.axon-client-portal .cp-main-grid{display:grid;grid-template-columns:minmax(0,1.18fr) minmax(280px,.82fr);gap:13px;margin:0 0 14px}
.axon-client-portal .cp-panel{min-width:0;margin:0 0 14px;padding:20px;border:1px solid var(--client-line);border-radius:15px;background:linear-gradient(145deg,#1a1511,#15100d);box-shadow:0 9px 24px rgba(0,0,0,.11)}
.axon-client-portal .cp-main-grid>.cp-panel{height:100%;margin:0}
.axon-client-portal .cp-panel-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:15px}
.axon-client-portal .cp-panel-heading h3,.axon-client-portal .cp-section-heading h3{margin:0;color:#fff5eb;font:750 16px/1.3 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.25px}
.axon-client-portal .cp-panel-heading p,.axon-client-portal .cp-section-heading p{margin:5px 0 0;color:#9f9184;font-size:10px;line-height:1.55}
.axon-client-portal .cp-chip{padding:5px 8px;border:1px solid var(--client-line);border-radius:20px;color:#bca997;font-size:9px;white-space:nowrap}
.axon-client-portal .cp-bars{display:flex;align-items:flex-end;justify-content:space-around;gap:13px;min-height:195px;padding:16px 8px 0;border-bottom:1px solid rgba(226,190,158,.12);background:repeating-linear-gradient(to bottom,transparent 0,transparent 47px,rgba(226,190,158,.055) 48px)}
.axon-client-portal .cp-bar-column{display:flex;flex:1;min-width:0;align-items:center;flex-direction:column;justify-content:flex-end;gap:7px;height:180px}
.axon-client-portal .cp-bar-column>strong{color:#d7c5b3;font-size:9px;font-variant-numeric:tabular-nums}
.axon-client-portal .cp-bar-track{display:flex;align-items:flex-end;width:min(100%,34px);height:125px;overflow:hidden;border-radius:7px 7px 3px 3px;background:rgba(255,255,255,.035)}
.axon-client-portal .cp-bar-track i{display:block;width:100%;min-height:4px;border-radius:7px 7px 2px 2px;background:linear-gradient(180deg,#f4b57f,#b96937);box-shadow:0 0 17px rgba(221,137,78,.15)}
.axon-client-portal .cp-bar-column>small{color:#96887b;font-size:8px}
.axon-client-portal .cp-insight-row{display:flex;align-items:flex-start;gap:10px;padding:12px 0;border-top:1px solid rgba(226,190,158,.1)}
.axon-client-portal .cp-insight-row:first-of-type{border-top:0}
.axon-client-portal .cp-insight-row>i{width:23px;height:23px;flex:0 0 23px;display:grid;place-items:center;border-radius:7px;background:rgba(226,148,89,.1);color:#efb17d;font-size:9px;font-style:normal;font-weight:800}
.axon-client-portal .cp-insight-row p{margin:2px 0 0;color:#d3c5b7;font-size:10px;line-height:1.6}
.axon-client-portal .cp-disclaimer{display:block;margin-top:11px;color:#82766b;font-size:8px;line-height:1.5}
.axon-client-portal .cp-goals-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.axon-client-portal .cp-goal{min-width:0;padding:13px;border:1px solid rgba(226,190,158,.1);border-radius:11px;background:rgba(8,7,6,.18)}
.axon-client-portal .cp-goal>div:first-child b{display:block;color:#f5e9dd;font-size:11px}
.axon-client-portal .cp-goal>div:first-child span{display:block;margin-top:4px;color:#9e9083;font-size:9px}
.axon-client-portal .cp-goal>strong{display:block;margin:10px 0;color:#f8eee4;font-size:13px;font-variant-numeric:tabular-nums}
.axon-client-portal .cp-goal>strong small{color:#9d8f83;font-size:9px;font-weight:500}
.axon-client-portal .cp-progress{height:6px;overflow:hidden;border-radius:10px;background:#33271f}
.axon-client-portal .cp-progress i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,#b86b3b,#f0b17d)}
.axon-client-portal .cp-goal-caption{display:block;margin-top:7px;color:#a99887;font-size:9px}
.axon-client-portal .cp-section-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin:22px 0 10px}
.axon-client-portal .cp-section-heading button,.axon-client-portal .cp-link-button{border:0;background:none;color:#edaa76;font-size:10px;font-weight:800;cursor:pointer}
.axon-client-portal .cp-empty{display:grid;gap:6px;min-height:100px;align-content:center;padding:20px;border:1px dashed rgba(226,190,158,.19);border-radius:11px;color:#a99b8e;font-size:10px;line-height:1.6}
.axon-client-portal .cp-empty b{color:#f4e9de;font-size:13px}
.axon-client-portal .cp-campaign-list{display:grid;gap:12px}
.axon-client-portal .cp-campaign-list-head{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap}
.axon-client-portal .cp-campaign-list-copy strong{display:block;color:#f8eee5;font-size:12px}
.axon-client-portal .cp-campaign-list-copy span{display:block;margin-top:4px;color:#9d8f83;font-size:9px}
.axon-client-portal .cp-campaign-filter{display:flex;gap:5px;flex-wrap:wrap}
.axon-client-portal .cp-campaign-filter button{min-height:32px;padding:0 10px;border:1px solid var(--client-line);border-radius:8px;background:#100d0b;color:#b5a799;font-size:9px;font-weight:700;cursor:pointer}
.axon-client-portal .cp-campaign-filter button.active{border-color:rgba(226,158,111,.3);background:rgba(226,148,89,.13);color:#ffd0a5}
.axon-client-portal .cp-campaign-grid-v2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}
.axon-client-portal .cp-campaign-card-v2{min-width:0;padding:17px;border:1px solid var(--client-line);border-radius:13px;background:linear-gradient(145deg,#1d1712,#15100d);transition:transform .18s,border-color .18s}
.axon-client-portal .cp-campaign-card-v2:hover{transform:translateY(-2px);border-color:rgba(226,158,111,.32)}
.axon-client-portal .cp-campaign-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.axon-client-portal .cp-campaign-brand{color:#e9ac78;font-size:9px;font-weight:800}
.axon-client-portal .cp-campaign-card-v2 h4{margin:12px 0 5px;color:#fff5eb;font:750 15px/1.35 "Bricolage Grotesque",Inter,sans-serif}
.axon-client-portal .cp-campaign-objective{min-height:0;margin:0;color:#ad9e90;font-size:10px;line-height:1.6}
.axon-client-portal .cp-campaign-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:14px}
.axon-client-portal .cp-campaign-stat{display:grid;gap:5px;min-width:0;padding:10px;border:1px solid rgba(226,190,158,.09);border-radius:9px;background:rgba(8,7,6,.22)}
.axon-client-portal .cp-campaign-stat span{color:#a99a8d;font-size:8px}
.axon-client-portal .cp-campaign-stat b{color:#f7eade;font-size:12px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.axon-client-portal .cp-campaign-dates{margin-top:12px;padding-top:9px;border-top:1px solid rgba(226,190,158,.1);color:#958679;font-size:9px}
.axon-client-portal .cp-status{display:inline-flex;align-items:center;padding:5px 8px;border-radius:20px;font-size:8px;font-weight:800;white-space:nowrap}
.axon-client-portal .cp-status.active,.axon-client-portal .cp-status.approved{background:rgba(117,210,181,.12);color:#88d8bf}
.axon-client-portal .cp-status.pending,.axon-client-portal .cp-status.changes_requested{background:rgba(233,154,85,.13);color:#f2b17c}
.axon-client-portal .cp-status.paused,.axon-client-portal .cp-status.completed,.axon-client-portal .cp-status.cancelled{background:rgba(255,255,255,.07);color:#b5a89b}
.axon-client-portal .cp-delivery-row{display:flex;align-items:center;gap:12px;padding:13px 0;border-bottom:1px solid rgba(226,190,158,.1)}
.axon-client-portal .cp-delivery-row:last-child{border:0}
.axon-client-portal .cp-delivery-row>div{flex:1;min-width:0}
.axon-client-portal .cp-delivery-row b{display:block;color:#f8eee4;font-size:11px}
.axon-client-portal .cp-delivery-row small{display:block;margin-top:4px;color:#9e9083;font-size:9px}
.axon-client-portal .cp-delivery-row button{border:0;background:none;color:#eeb07b;font-size:10px;font-weight:800;cursor:pointer}
.axon-client-portal .cp-file-icon{width:35px;height:35px;flex:0 0 35px;display:grid;place-items:center;border:1px solid rgba(226,158,111,.16);border-radius:10px;background:rgba(226,148,89,.09);color:#efb17e}
.axon-client-portal .cp-delivery-card{padding:17px 0;border-bottom:1px solid rgba(226,190,158,.11)}
.axon-client-portal .cp-delivery-card:last-child{border:0}
.axon-client-portal .cp-delivery-top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.axon-client-portal .cp-delivery-card h4{margin:11px 0 5px;color:#fff4e9;font:750 15px "Bricolage Grotesque",Inter,sans-serif}
.axon-client-portal .cp-delivery-card>p{margin:0 0 8px;color:#b0a192;font-size:10px;line-height:1.6}
.axon-client-portal .cp-delivery-card>small{display:block;color:#958679;font-size:9px}
.axon-client-portal .cp-delivery-card>a{display:inline-flex;margin-top:12px;color:#efad78;font-size:10px;font-weight:800;text-decoration:none}
.axon-client-portal .cp-feedback{display:grid;gap:4px;margin-top:12px;padding:11px;border:1px solid var(--client-line);border-radius:9px;background:rgba(255,255,255,.025)}
.axon-client-portal .cp-feedback b{color:#efb17e;font-size:9px}
.axon-client-portal .cp-feedback span{color:#c9b9a9;font-size:10px;line-height:1.5}
.axon-client-portal .cp-actions{display:flex;gap:8px;margin-top:14px}
.axon-client-portal .cp-button-primary,.axon-client-portal .cp-button-secondary{min-height:39px;padding:0 14px;border-radius:9px;font-size:10px;font-weight:800;cursor:pointer}
.axon-client-portal .cp-button-primary{border:1px solid #f0a46b;background:linear-gradient(135deg,#f0aa73,#d58149);color:#24160d;box-shadow:0 6px 18px rgba(209,122,64,.14)}
.axon-client-portal .cp-button-primary:hover{filter:brightness(1.06)}
.axon-client-portal .cp-button-primary:disabled{opacity:.5;cursor:wait}
.axon-client-portal .cp-button-secondary{border:1px solid var(--client-line);background:rgba(255,255,255,.025);color:#e5d5c5}
.axon-client-portal .cp-table-wrap{overflow-x:auto;border:1px solid rgba(226,190,158,.12);border-radius:11px}
.axon-client-portal .cp-table{width:100%;min-width:650px;border-collapse:collapse}
.axon-client-portal .cp-table th{padding:12px;text-align:left;background:#211912;color:#ae9d8d;font-size:8px;letter-spacing:.8px}
.axon-client-portal .cp-table td{padding:12px;border-top:1px solid rgba(226,190,158,.1);color:#e6d9cb;font-size:10px}
.axon-client-portal .cp-table td:first-child b,.axon-client-portal .cp-table td:first-child small{display:block}
.axon-client-portal .cp-table td:first-child small{margin-top:4px;color:#a49485;font-size:9px}
.axon-client-portal .cp-footnote{margin:10px 0 0;color:#8c7f73;font-size:8px;line-height:1.5}
.axon-client-portal .cp-source-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid rgba(226,190,158,.1)}
.axon-client-portal .cp-source-row b{display:block;color:#f5e9dc;font-size:11px}
.axon-client-portal .cp-source-row span{display:block;margin-top:4px;color:#a8998b;font-size:9px}
.axon-client-portal .cp-source-row strong{color:#f7eadd;font-size:12px}
.axon-client-portal .cp-insights-panel{margin-top:12px}
.axon-client-portal .cp-contact-card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:17px 19px;margin:17px 0 0;border:1px solid rgba(226,158,111,.2);border-radius:13px;background:radial-gradient(ellipse at 100% 0%,rgba(226,148,89,.12),transparent 50%),#19130f}
.axon-client-portal .cp-contact-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:11px;background:rgba(226,148,89,.12);color:#f2b27f;font-size:18px}
.axon-client-portal .cp-contact-copy>span{color:#e9a66f;font-size:8px;font-weight:800;letter-spacing:1px}
.axon-client-portal .cp-contact-copy h3{margin:4px 0;color:#fff4e8;font:750 14px "Bricolage Grotesque",Inter,sans-serif}
.axon-client-portal .cp-contact-copy p{margin:0;color:#ad9e90;font-size:9px;line-height:1.6}
.axon-client-portal .cp-contact-copy small{display:block;margin-top:6px;color:#918274;font-size:8px}
.axon-client-portal .cp-contact-card>button{white-space:nowrap}
.axon-client-portal .cp-messages-panel{display:flex;flex-direction:column;gap:0;overflow:hidden;padding:0}
.axon-client-portal .cp-messages-panel>.cp-panel-heading{margin:0;padding:19px 21px;border-bottom:1px solid var(--client-line);background:linear-gradient(110deg,rgba(226,148,89,.09),transparent 65%)}
.axon-client-portal .cp-message-instructions{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:15px 18px 10px}
.axon-client-portal .cp-message-instructions>div{display:grid;gap:5px;padding:11px 12px;border:1px solid var(--client-line);border-radius:10px;background:rgba(255,255,255,.02)}
.axon-client-portal .cp-message-instructions b{color:#f3e6d8;font-size:10px}
.axon-client-portal .cp-message-instructions span{color:#ad9e90;font-size:9px;line-height:1.55}
.axon-client-portal .cp-message-instructions button{justify-self:start;border:0;background:none;color:#efad78;font-size:9px;font-weight:800;cursor:pointer}
.axon-client-portal .cp-message-thread-label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 19px;padding:11px 0;border-bottom:1px solid var(--client-line)}
.axon-client-portal .cp-message-thread-label b{color:#f6eadf;font-size:10px}
.axon-client-portal .cp-message-thread-label span{color:#96877a;font-size:8px}
.axon-client-portal .cp-message-list{display:flex;flex-direction:column;gap:11px;min-height:300px;max-height:min(54vh,580px);overflow:auto;padding:20px clamp(14px,3vw,26px);background-color:#100d0b;background-image:radial-gradient(rgba(255,255,255,.025) .7px,transparent .7px);background-size:17px 17px}
.axon-client-portal .cp-message{width:fit-content;max-width:min(78%,620px);padding:11px 14px;border:1px solid rgba(226,190,158,.12);border-radius:13px 13px 13px 4px;background:#211a15;box-shadow:0 5px 16px rgba(0,0,0,.12)}
.axon-client-portal .cp-message.from-client{align-self:flex-end;border-color:rgba(226,158,111,.25);border-radius:13px 13px 4px 13px;background:linear-gradient(145deg,#392719,#2a1d14)}
.axon-client-portal .cp-message>span{display:block;margin-bottom:4px;color:#efb17e;font-size:9px;font-weight:800}
.axon-client-portal .cp-message p{margin:0;color:#fff4e9;font-size:11px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.axon-client-portal .cp-message small{display:block;margin-top:7px;color:#9f9082;font-size:8px;text-align:right}
.axon-client-portal .cp-message-empty{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:25px 15px;text-align:center}
.axon-client-portal .cp-message-empty>span{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:rgba(226,148,89,.12);color:#efb17e}
.axon-client-portal .cp-message-empty b{color:#fff4e9;font-size:13px}
.axon-client-portal .cp-message-empty p,.axon-client-portal .cp-message-empty small{max-width:380px;margin:0;color:#a99b8e;font-size:9px;line-height:1.6}
.axon-client-portal .cp-message-form{display:grid;gap:8px;margin:0;padding:14px 18px 17px;border-top:1px solid var(--client-line);background:#17120f}
.axon-client-portal .cp-message-form>label{color:#e8dacc;font-size:10px;font-weight:750}
.axon-client-portal .cp-message-form textarea,.axon-client-portal .cp-review-modal textarea{width:100%;min-height:58px;padding:12px;border:1px solid var(--client-line);border-radius:10px;background:#100d0b;color:#fff5eb;font:11px/1.55 Inter,system-ui,sans-serif;resize:vertical;outline:none}
.axon-client-portal .cp-message-form textarea:focus,.axon-client-portal .cp-review-modal textarea:focus{border-color:#d98d56}
.axon-client-portal .cp-message-form-footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
.axon-client-portal .cp-message-form-footer small{max-width:470px;color:#9b8d80;font-size:8px;line-height:1.5}
.axon-client-portal .cp-modal-backdrop{position:fixed;inset:0;z-index:90;display:grid;place-items:center;overflow:auto;padding:18px;background:rgba(4,3,2,.78);backdrop-filter:blur(8px)}
.axon-client-portal .cp-review-modal{position:relative;width:min(100%,500px);padding:26px;border:1px solid rgba(226,158,111,.25);border-radius:17px;background:#1a1410;box-shadow:0 28px 90px rgba(0,0,0,.55)}
.axon-client-portal .cp-modal-close{position:absolute;top:10px;right:14px;border:0;background:none;color:#b9aa9b;font-size:25px;cursor:pointer}
.axon-client-portal .cp-review-modal h3{margin:9px 0 7px;color:#fff4e9;font:800 22px "Bricolage Grotesque",Inter,sans-serif}
.axon-client-portal .cp-review-modal>p{margin:0 0 17px;color:#b09f90;font-size:11px;line-height:1.6}
.axon-client-portal .cp-review-modal label{display:grid;gap:8px;color:#e7d8ca;font-size:10px;font-weight:750}
.axon-client-portal .cp-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.axon-client-portal .agency-footer{padding:22px 2px 0;margin-top:19px;border-top:1px solid rgba(226,190,158,.09);color:#83766b;font-size:9px}
.axon-client-portal button,.axon-client-portal a,.axon-client-portal select,.axon-client-portal textarea{font-family:inherit}
.axon-client-portal button:focus-visible,.axon-client-portal a:focus-visible,.axon-client-portal select:focus-visible,.axon-client-portal textarea:focus-visible{outline:2px solid #e99a55;outline-offset:3px}
@media(max-width:1050px){
  .axon-client-portal .cp-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .axon-client-portal .cp-main-grid{grid-template-columns:1fr}
  .axon-client-portal .cp-goals-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:760px){
  .axon-client-portal.axon-agency-app{flex-direction:column;align-items:stretch}
  .axon-client-portal .agency-sidebar{position:sticky;top:0;z-index:60;width:100%;height:auto;flex:0 0 auto;display:block;padding:calc(12px + env(safe-area-inset-top)) 15px 8px;border-right:0;border-bottom:1px solid var(--client-line);background:rgba(17,13,10,.96);backdrop-filter:blur(22px)}
  .axon-client-portal .agency-sidebar>.axon-brand-lockup{padding:0 3px}
  .axon-client-portal .agency-switcher,.axon-client-portal .agency-nav-label,.axon-client-portal .agency-sidebar-bottom{display:none}
  .axon-client-portal .agency-nav{display:flex;gap:5px;overflow-x:auto;padding:10px 0 1px;scrollbar-width:none}
  .axon-client-portal .agency-nav::-webkit-scrollbar{display:none}
  .axon-client-portal .agency-nav button{height:39px;min-width:max-content;flex:0 0 auto;padding:0 11px;border:1px solid var(--client-line);border-radius:9px;background:#1b1511;font-size:10px}
  .axon-client-portal .agency-nav button>span{width:auto;margin-right:6px;font-size:13px}
  .axon-client-portal .agency-nav button.active{box-shadow:inset 0 -2px 0 #e99a55}
  .axon-client-portal .agency-nav button em{display:none}
  .axon-client-portal .agency-topbar{height:51px;padding:0 16px}
  .axon-client-portal .agency-topbar-right{gap:9px}
  .axon-client-portal .secure-indicator{font-size:9px}
  .axon-client-portal .topbar-initials{width:29px;height:29px}
  .axon-client-portal .agency-content{padding:23px 15px 23px}
  .axon-client-portal .agency-heading{margin-bottom:18px}
  .axon-client-portal .agency-heading h1{font-size:27px}
  .axon-client-portal .agency-heading p{font-size:11px}
  .axon-client-portal .axon-client-welcome{grid-template-columns:1fr;gap:15px;padding:19px;margin-bottom:19px}
  .axon-client-portal .axon-client-welcome-copy{gap:12px}
  .axon-client-portal .axon-client-welcome-logo{width:50px;height:50px;flex-basis:50px;border-radius:13px;font-size:19px}
  .axon-client-portal .axon-client-welcome-copy h2{font-size:21px}
  .axon-client-portal .axon-client-welcome-copy p{font-size:10px}
  .axon-client-portal .axon-client-welcome-status{grid-template-columns:1fr auto;align-items:center;gap:4px 10px;padding:11px 12px}
  .axon-client-portal .axon-client-welcome-status>span{grid-column:1/-1}
  .axon-client-portal .axon-client-welcome-status strong{font-size:14px}
  .axon-client-portal .axon-client-welcome-status small{font-size:9px}
  .axon-client-portal .axon-client-welcome-status button{grid-column:2;grid-row:2/4;align-self:center}
  .axon-client-portal .cp-toolbar{align-items:stretch;flex-direction:column;gap:11px}
  .axon-client-portal .cp-toolbar label{justify-content:space-between}
  .axon-client-portal .cp-toolbar select{min-width:0;flex:0 1 58%;max-width:220px}
  .axon-client-portal .cp-metrics-grid{gap:8px}
  .axon-client-portal .cp-metric{min-height:116px;padding:13px;border-radius:12px}
  .axon-client-portal .cp-metric>strong{font-size:clamp(20px,5.7vw,25px);margin-top:10px}
  .axon-client-portal .cp-metric-top{font-size:9px}
  .axon-client-portal .cp-metric-top i{width:23px;height:23px;font-size:9px}
  .axon-client-portal .cp-panel{padding:15px;border-radius:13px}
  .axon-client-portal .cp-main-grid{gap:9px}
  .axon-client-portal .cp-panel-heading{align-items:flex-start;flex-direction:row}
  .axon-client-portal .cp-panel-heading h3,.axon-client-portal .cp-section-heading h3{font-size:14px}
  .axon-client-portal .cp-bars{min-height:173px;gap:7px;padding-inline:0}
  .axon-client-portal .cp-bar-column{height:160px}
  .axon-client-portal .cp-bar-track{height:110px;width:min(100%,27px)}
  .axon-client-portal .cp-bar-column>small{font-size:7px}
  .axon-client-portal .cp-goals-grid{grid-template-columns:1fr}
  .axon-client-portal .cp-campaign-grid-v2{grid-template-columns:1fr}
  .axon-client-portal .cp-campaign-list-head{align-items:flex-start;flex-direction:column}
  .axon-client-portal .cp-campaign-filter{width:100%}
  .axon-client-portal .cp-campaign-filter button{flex:1;padding:0 7px;font-size:8px}
  .axon-client-portal .cp-contact-card{grid-template-columns:auto minmax(0,1fr);padding:14px;gap:10px}
  .axon-client-portal .cp-contact-card>button{grid-column:1/-1;width:100%}
  .axon-client-portal .cp-message-instructions{grid-template-columns:1fr;margin:12px}
  .axon-client-portal .cp-message-thread-label{align-items:flex-start;flex-direction:column;gap:4px;margin-inline:13px}
  .axon-client-portal .cp-message-list{min-height:270px;max-height:48vh;padding:15px 11px}
  .axon-client-portal .cp-message{max-width:91%}
  .axon-client-portal .cp-message-form{padding:12px}
  .axon-client-portal .cp-message-form-footer{align-items:stretch;flex-direction:column}
  .axon-client-portal .cp-message-form-footer button{width:100%}
  .axon-client-portal .cp-review-modal{padding:23px 17px}
  .axon-client-portal .cp-modal-actions{flex-direction:column-reverse}
  .axon-client-portal .cp-modal-actions button{width:100%}
  .axon-client-portal .agency-footer{flex-direction:column;gap:6px}
}
@media(max-width:390px){
  .axon-client-portal .agency-topbar .secure-indicator{display:none}
  .axon-client-portal .agency-content{padding-inline:12px}
  .axon-client-portal .cp-metric{padding:11px}
  .axon-client-portal .cp-metric>strong{font-size:20px}
  .axon-client-portal .cp-campaign-filter button{font-size:7px}
}
@media(prefers-reduced-motion:reduce){
  .axon-client-portal *,.axon-client-portal *:before,.axon-client-portal *:after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
}
`;

function isoDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}
function dateLabel(value: string, full = false) {
  const date = new Date(value + (value.length === 10 ? "T12:00:00" : ""));
  return new Intl.DateTimeFormat("pt-BR", full ? { day: "2-digit", month: "long", year: "numeric" } : { day: "2-digit", month: "short" }).format(date);
}
function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
}
function numberLabel(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
function percent(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
}
function statusLabel(value: string) {
  const names: Record<string, string> = { active: "Em andamento", planning: "Em planejamento", draft: "Em planejamento", paused: "Pausada", completed: "Concluída", cancelled: "Encerrada" };
  return names[value] || value;
}
function sourceLabel(value: string) {
  const names: Record<string, string> = { meta_ads: "Meta Ads", google_ads: "Google Ads", manual: "Registro manual", other: "Outra origem" };
  return names[value] || value;
}
function metricLabel(value: string) {
  const names: Record<string, string> = { leads: "Leads", conversions: "Conversões", spend: "Investimento", clicks: "Cliques", impressions: "Impressões", revenue: "Receita atribuída" };
  return names[value] || value;
}
function metricValue(snapshot: Snapshot, key: string) {
  if (key === "revenue") return Number(snapshot.conversion_value || 0);
  return Number((snapshot as unknown as Record<string, number>)[key] || 0);
}
function aggregate(snapshots: Snapshot[]) {
  return snapshots.reduce((total, item) => ({
    spend: total.spend + Number(item.spend || 0),
    impressions: total.impressions + Number(item.impressions || 0),
    reach: total.reach + Number(item.reach || 0),
    clicks: total.clicks + Number(item.clicks || 0),
    leads: total.leads + Number(item.leads || 0),
    conversions: total.conversions + Number(item.conversions || 0),
    revenue: total.revenue + Number(item.conversion_value || 0)
  }), { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, conversions: 0, revenue: 0 });
}
function accountRollupSnapshots(snapshots: Snapshot[]) {
  const groups = new Map<string, Snapshot[]>();
  snapshots.forEach((item) => {
    const key = [item.source, item.period_start, item.period_end].join("|");
    groups.set(key, [...(groups.get(key) || []), item]);
  });
  return Array.from(groups.values()).flatMap((group) => {
    const accountRows = group.filter((item) => item.campaign_id == null);
    return accountRows.length > 0 ? accountRows : group;
  });
}
function comparison(current: number, previous: number) {
  return previous <= 0 ? null : ((current - previous) / previous) * 100;
}

export default function ClientPortalDashboard({
  profile, agencyName, userId, campaigns: initialCampaigns, deliveries: initialDeliveries,
  messages: initialMessages, snapshots: initialSnapshots, goals: initialGoals
}: {
  profile: ClientProfile; agencyName: string; userId: string; campaigns: Campaign[];
  deliveries: Delivery[]; messages: Message[]; snapshots: Snapshot[]; goals: Goal[];
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<Period>("30");
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [deliverySignedUrls, setDeliverySignedUrls] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState(initialMessages);
  const [messageText, setMessageText] = useState("");
  const [reviewingId, setReviewingId] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewMode, setReviewMode] = useState<"approved" | "changes_requested">("approved");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    const allowed: Tab[] = ["overview", "performance", "campaigns", "deliveries", "messages"];
    if (requested && allowed.includes(requested as Tab)) setTab(requested as Tab);
  }, []);

  useEffect(() => {
    setCampaigns(initialCampaigns);
  }, [initialCampaigns]);

  useEffect(() => {
    let active = true;
    async function resolveDeliveryFiles() {
      const entries = await Promise.all(deliveries.map(async (delivery) => {
        if (!delivery.file_url) return [delivery.id, ""] as const;
        if (/^https:\/\//i.test(delivery.file_url)) return [delivery.id, delivery.file_url] as const;
        const { data } = await supabase.storage.from("axon-client-deliveries").createSignedUrl(delivery.file_url, 60 * 60);
        return [delivery.id, data?.signedUrl || ""] as const;
      }));
      if (active) setDeliverySignedUrls(Object.fromEntries(entries.filter((entry) => entry[1])));
    }
    void resolveDeliveryFiles();
    return () => { active = false; };
  }, [deliveries, supabase]);

  useEffect(() => {
    let wasHidden = document.visibilityState === "hidden";
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const handleVisibility = () => {
      const isHidden = document.visibilityState === "hidden";
      if (wasHidden && !isHidden) router.refresh();
      wasHidden = isHidden;
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", handleVisibility);
    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 10 * 60 * 1000);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(refreshInterval);
    };
  }, [router]);

  const companyName = profile.company_name?.trim() || profile.name;
  const latestMessage = messages[messages.length - 1] || null;
  const pending = deliveries.filter((item) => item.approval_status === "pending");
  const activeCampaigns = campaigns.filter((item) => item.status === "active");
  const dateRange = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    let start = new Date(today);
    let end = new Date(today);
    if (period === "current_month") {
      start = new Date(today.getFullYear(), today.getMonth(), 1, 12);
    } else if (period === "previous_month") {
      start = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12);
      end = new Date(today.getFullYear(), today.getMonth(), 0, 12);
    } else {
      start.setDate(start.getDate() - Number(period) + 1);
    }
    const durationDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    const previousEnd = new Date(start);
    previousEnd.setDate(previousEnd.getDate() - 1);
    const previousStart = new Date(previousEnd);
    previousStart.setDate(previousStart.getDate() - durationDays + 1);
    return { start: isoDate(start), end: isoDate(end), previousStart: isoDate(previousStart), previousEnd: isoDate(previousEnd) };
  }, [period]);
  // Só considera períodos inteiramente contidos na janela selecionada: evita atribuir o total de um mês a apenas sete dias.
  const currentSnapshots = initialSnapshots.filter((item) => item.period_start >= dateRange.start && item.period_end <= dateRange.end);
  const previousSnapshots = initialSnapshots.filter((item) => item.period_start >= dateRange.previousStart && item.period_end <= dateRange.previousEnd);
  const rollupSnapshots = accountRollupSnapshots(currentSnapshots);
  const previousRollupSnapshots = accountRollupSnapshots(previousSnapshots);
  const totals = aggregate(rollupSnapshots);
  const previousTotals = aggregate(previousRollupSnapshots);
  const hasCurrentData = currentSnapshots.length > 0;
  const hasPreviousData = previousSnapshots.length > 0;
  const cpl = totals.leads > 0 ? totals.spend / totals.leads : null;
  const ctr = totals.impressions > 0 ? totals.clicks / totals.impressions * 100 : null;
  const cpc = totals.clicks > 0 ? totals.spend / totals.clicks : null;
  const cpm = totals.impressions > 0 ? totals.spend / totals.impressions * 1000 : null;
  const roas = totals.spend > 0 && totals.revenue > 0 ? totals.revenue / totals.spend : null;

  const trendMap = new Map<string, { leads: number }>();
  rollupSnapshots.forEach((item) => {
    const old = trendMap.get(item.period_start) || { leads: 0 };
    trendMap.set(item.period_start, { leads: old.leads + Number(item.leads || 0) });
  });
  const trend = Array.from(trendMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-9);
  const maxLeads = Math.max(1, ...trend.map((item) => item[1].leads));
  const sourceMap = new Map<string, { spend: number; leads: number; impressions: number }>();
  rollupSnapshots.forEach((item) => {
    const old = sourceMap.get(item.source) || { spend: 0, leads: 0, impressions: 0 };
    sourceMap.set(item.source, { spend: old.spend + Number(item.spend || 0), leads: old.leads + Number(item.leads || 0), impressions: old.impressions + Number(item.impressions || 0) });
  });
  const sources = Array.from(sourceMap.entries()).sort((a, b) => b[1].spend - a[1].spend);
  const goalsWithProgress = initialGoals.filter((goal) => goal.is_active).map((goal) => {
    const related = accountRollupSnapshots(initialSnapshots.filter((item) => item.period_start >= goal.period_start && item.period_end <= goal.period_end));
    const actual = related.reduce((sum, item) => sum + metricValue(item, goal.metric_key), 0);
    const target = Number(goal.target_value);
    return { ...goal, actual, progress: target > 0 ? actual / target * 100 : 0 };
  });
  const campaignStats = campaigns.map((campaign) => {
    const related = currentSnapshots.filter((item) => item.campaign_id === campaign.id);
    return { campaign, total: aggregate(related), hasData: related.length > 0 };
  });

  const insights: string[] = [];
  if (!hasCurrentData) {
    insights.push("Ainda não há registros de desempenho para este período. A equipe poderá publicar resultados pelo workspace da agência.");
  } else {
    if (hasPreviousData && previousTotals.leads > 0) {
      const delta = comparison(totals.leads, previousTotals.leads);
      if (delta != null) insights.push("A geração de leads " + (delta >= 0 ? "cresceu " : "recuou ") + Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "% em relação ao período anterior.");
    } else {
      insights.push("Os resultados deste período já estão registrados. Ainda não há histórico suficiente para uma comparação equivalente.");
    }
    if (totals.leads > 0 && cpl != null) insights.push("O custo médio por lead registrado no período foi de " + money(cpl) + ".");
    else if (totals.spend > 0) insights.push("Há investimento registrado, mas ainda não existem leads contabilizados neste período.");
    if (totals.impressions > 0 && ctr != null) insights.push("A taxa de cliques calculada sobre os registros disponíveis foi de " + percent(ctr) + ".");
  }

  async function reviewDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewingId) return;
    if (reviewMode === "changes_requested" && !reviewComment.trim()) {
      setError("Descreva o ajuste que precisa ser feito antes de enviar.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: reviewError } = await supabase.rpc("axon_client_review_delivery", {
      p_delivery_id: reviewingId, p_decision: reviewMode, p_comment: reviewComment.trim() || null
    });
    if (reviewError) {
      setError(reviewError.message);
    } else {
      setDeliveries((current) => current.map((item) => item.id === reviewingId ? { ...item, approval_status: reviewMode, client_comment: reviewComment.trim() || null } : item));
      await dispatchAxonClientNotification(supabase, "delivery_reviewed", reviewingId);
      setNotice(reviewMode === "approved" ? "Entrega aprovada. A equipe da agência já pode seguir." : "Sua solicitação de ajuste foi enviada à equipe.");
      setReviewingId(""); setReviewComment("");
    }
    setBusy(false);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = messageText.trim();
    if (!body) return;
    setBusy(true); setError("");
    const { data: created, error: sendError } = await supabase.from("axon_client_messages").insert({
      agency_id: profile.agency_id, client_id: profile.id, sender_user_id: userId, sender_type: "client", is_internal: false, body
    }).select("id,body,sender_user_id,sender_type,created_at").single();
    if (sendError) setError(sendError.message);
    else if (created) {
      setMessages((current) => [...current, created as Message]);
      setMessageText("");
      await dispatchAxonClientNotification(supabase, "message_received", created.id);
      setNotice("Mensagem enviada. A equipe da agência poderá responder por este mesmo canal.");
    }
    setBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/axon-client/login");
  }
  function openReview(id: string, mode: "approved" | "changes_requested") {
    setReviewingId(id); setReviewMode(mode); setReviewComment(""); setError("");
  }
  function metricCard(title: string, value: string, detail: string, delta: number | null, icon: string) {
    return <article className="cp-metric" key={title}><div className="cp-metric-top"><span>{title}</span><i>{icon}</i></div><strong>{value}</strong><small>{detail}</small>{delta != null && <em className={delta >= 0 ? "positive" : "negative"}>{delta >= 0 ? "▲ " : "▼ "}{Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% vs. período anterior</em>}</article>;
  }
  function renderGoals(limit?: number) {
    const visible = limit ? goalsWithProgress.slice(0, limit) : goalsWithProgress;
    if (!visible.length) return <div className="cp-empty"><b>Nenhuma meta publicada ainda</b><span>Quando a equipe definir uma meta, seu progresso será exibido aqui.</span></div>;
    return <div className="cp-goals-grid">{visible.map((goal) => <article className="cp-goal" key={goal.id}><div><b>{goal.name}</b><span>{metricLabel(goal.metric_key)} · até {dateLabel(goal.period_end)}</span></div><strong>{goal.metric_key === "spend" || goal.metric_key === "revenue" ? money(goal.actual) : numberLabel(goal.actual)} <small>/ {goal.metric_key === "spend" || goal.metric_key === "revenue" ? money(Number(goal.target_value)) : numberLabel(Number(goal.target_value))}</small></strong><div className="cp-progress"><i style={{ width: Math.min(100, goal.progress) + "%" }} /></div><small className="cp-goal-caption">{Math.min(100, goal.progress).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da meta</small></article>)}</div>;
  }

  const clientNav: { id: Tab; label: string; icon: string }[] = [
    { id: "overview", label: "Visão geral", icon: "⌂" },
    { id: "campaigns", label: "Campanhas", icon: "◈" },
    { id: "performance", label: "Performance", icon: "↗" },
    { id: "deliveries", label: "Entregas", icon: "▣" },
    { id: "messages", label: "Mensagens", icon: "✉" }
  ];

  return (
    <div className="axon-agency-app axon-client-portal axon-client-workspace">
      <style jsx global>{agencyStyles}</style>
      <style jsx global>{clientWorkspaceStyles}</style>
      <aside className="agency-sidebar">
        <AxonClientBrand subtitle="CLIENT OPERATING SYSTEM" />
        <div className="agency-switcher">
          <span className="agency-avatar">{companyName.slice(0, 1).toUpperCase()}</span>
          <span><b>{companyName}</b><small>Workspace da empresa</small></span>
          <span className="switch-chevron">⌄</span>
        </div>
        <div className="agency-nav-label">ÁREA DA EMPRESA</div>
        <nav className="agency-nav" aria-label="Navegação principal">
          {clientNav.map((item) => (
            <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>
              <span>{item.icon}</span>{item.label}
              {item.id === "deliveries" && pending.length > 0 && <em>{pending.length}</em>}
            </button>
          ))}
        </nav>
        <div className="agency-sidebar-bottom">
          <div className="agency-profile">
            <span className="profile-avatar">{companyName.slice(0, 2).toUpperCase()}</span>
            <span><b>{companyName}</b><small>Cliente Axon</small></span>
          </div>
          <button className="agency-logout" onClick={signOut}>Sair da conta <span>↗</span></button>
        </div>
      </aside>

      <main className="agency-main">
        <header className="agency-topbar">
          <div className="agency-breadcrumb"><span>Axon Client</span><b>/</b><strong>{clientNav.find((item) => item.id === tab)?.label}</strong></div>
          <div className="agency-topbar-right"><NotificationCenter userId={userId} /><span className="secure-indicator"><i /> Ambiente privado</span><span className="topbar-initials">{companyName.slice(0, 2).toUpperCase()}</span></div>
        </header>
        <div className="agency-content">
          <div className="agency-heading">
            <div>
              <span className="axon-eyebrow">{companyName.toUpperCase()}</span>
              <h1>{clientNav.find((item) => item.id === tab)?.label}</h1>
              <p>{tab === "overview" ? "Acompanhe os principais indicadores e atividades da sua empresa." : tab === "campaigns" ? "Consulte suas campanhas, objetivos, canais e status." : tab === "performance" ? "Acompanhe resultados, indicadores e metas da sua empresa." : tab === "deliveries" ? "Revise materiais enviados e acompanhe suas aprovações." : "Converse diretamente com a equipe responsável pela sua conta."}</p>
            </div>
          </div>
          {notice && <div className="axon-notice" role="status">{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}
          {error && <div className="axon-error" role="alert">{error}</div>}
        {tab === "overview" && (
          <>
            <section className="axon-client-welcome">
              <div className="axon-client-welcome-copy">
                <div className="axon-client-welcome-logo">
                  {profile.company_logo_url && /^https:\/\//i.test(profile.company_logo_url)
                    ? <img src={profile.company_logo_url} alt={"Logo de " + companyName} loading="lazy" referrerPolicy="no-referrer" />
                    : companyName.slice(0, 1).toUpperCase()}
                </div>
                <div><span className="axon-eyebrow">WORKSPACE EXCLUSIVO · {agencyName.toUpperCase()}</span><h2>Olá, {companyName}.</h2><p>Sua operação de marketing, campanhas e resultados em um só lugar. Acompanhe o que está acontecendo e mantenha sua equipe alinhada com a Axon.</p></div>
              </div>
              <div className="axon-client-welcome-status">
                <span>VISÃO DA OPERAÇÃO</span>
                <strong>{activeCampaigns.length} {activeCampaigns.length === 1 ? "campanha ativa" : "campanhas ativas"}</strong>
                <small>{pending.length > 0 ? pending.length + (pending.length === 1 ? " entrega aguardando sua aprovação" : " entregas aguardando sua aprovação") : "Nenhuma aprovação pendente neste momento"}</small>
                <button type="button" onClick={() => setTab(pending.length > 0 ? "deliveries" : "campaigns")}>{pending.length > 0 ? "Revisar entregas" : "Acompanhar campanhas"} →</button>
              </div>
            </section>
            <div className="cp-toolbar"><div><span className="cp-eyebrow">PAINEL EXECUTIVO</span><h2>Indicadores da operação</h2><p>Resultados registrados e evolução no período selecionado.</p></div><label>Período<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="current_month">Mês atual</option><option value="previous_month">Mês anterior</option><option value="7">Últimos 7 dias</option><option value="10">Últimos 10 dias</option><option value="15">Últimos 15 dias</option><option value="20">Últimos 20 dias</option><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 12 meses</option></select></label></div>
            <section className="cp-metrics-grid">
              {metricCard("Investimento registrado", hasCurrentData ? money(totals.spend) : "—", hasCurrentData ? "Soma dos registros no período" : "Aguardando dados", hasPreviousData ? comparison(totals.spend, previousTotals.spend) : null, "R$")}
              {metricCard("Leads gerados", hasCurrentData ? numberLabel(totals.leads) : "—", hasCurrentData ? "Leads contabilizados" : "Aguardando dados", hasPreviousData ? comparison(totals.leads, previousTotals.leads) : null, "↗")}
              {metricCard("Custo por lead", cpl == null ? "—" : money(cpl), cpl == null ? "Depende de investimento e leads" : "Investimento ÷ leads", null, "CPL")}
              {metricCard("Conversões", hasCurrentData ? numberLabel(totals.conversions) : "—", hasCurrentData ? "Conversões registradas" : "Aguardando dados", hasPreviousData ? comparison(totals.conversions, previousTotals.conversions) : null, "◎")}
              {metricCard("Impressões", hasCurrentData ? numberLabel(totals.impressions) : "—", hasCurrentData ? "Exibições registradas" : "Aguardando dados", hasPreviousData ? comparison(totals.impressions, previousTotals.impressions) : null, "◌")}
              {metricCard("ROAS", roas == null ? "—" : roas.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "x", roas == null ? "Receita atribuída não informada" : "Receita atribuída ÷ investimento", null, "×")}
            </section>
            <div className="cp-main-grid">
              <section className="cp-panel cp-chart-panel"><div className="cp-panel-heading"><div><h3>Evolução de leads</h3><p>Registros agrupados pelo início de cada período</p></div><span className="cp-chip">{dateLabel(dateRange.start)} — {dateLabel(dateRange.end)}</span></div>
                {!hasCurrentData ? <div className="cp-empty"><b>Sem dados de performance</b><span>Quando a equipe registrar resultados, a evolução aparecerá aqui.</span></div> : <div className="cp-bars" role="img" aria-label="Gráfico de leads por período">{trend.map(([date, value]) => <div className="cp-bar-column" key={date}><strong>{numberLabel(value.leads)}</strong><span className="cp-bar-track"><i style={{ height: Math.max(5, value.leads / maxLeads * 100) + "%" }} /></span><small>{dateLabel(date)}</small></div>)}</div>}
              </section>
              <section className="cp-panel cp-insights"><div className="cp-panel-heading"><div><h3>Leitura de performance</h3><p>Observações calculadas a partir dos registros</p></div><span className="cp-insight-icon">✦</span></div>
                {insights.length === 0 ? <div className="cp-empty">Não há informações suficientes para gerar observações.</div> : insights.map((item, index) => <div className="cp-insight-row" key={index}><i>{index + 1}</i><p>{item}</p></div>)}<small className="cp-disclaimer">Análises descritivas, não recomendações automatizadas de investimento.</small>
              </section>
            </div>
            <section className="cp-panel cp-goals-panel"><div className="cp-panel-heading"><div><h3>Metas da sua empresa</h3><p>Acompanhamento dos objetivos definidos pela equipe Axon</p></div><button className="cp-link-button" onClick={() => setTab("performance")}>Ver performance →</button></div>{renderGoals(3)}</section>
            <div className="cp-section-heading"><div><h3>Campanhas em andamento</h3><p>Atividades cadastradas para sua empresa</p></div><button onClick={() => setTab("campaigns")}>Ver todas →</button></div>
            <CampaignList campaigns={activeCampaigns.slice(0, 3)} snapshots={currentSnapshots} />
            <div className="cp-section-heading"><div><h3>O que precisa da sua atenção</h3><p>Materiais aguardando sua validação</p></div><button onClick={() => setTab("deliveries")}>Ver entregas →</button></div>
            <section className="cp-panel">{pending.length === 0 ? <div className="cp-empty"><b>Tudo em dia.</b><span>Não há entregas aguardando aprovação neste momento.</span></div> : pending.slice(0, 3).map((delivery) => <article className="cp-delivery-row" key={delivery.id}><span className="cp-file-icon">↗</span><div><b>{delivery.title}</b><small>Enviada em {dateLabel(delivery.created_at, true)}</small></div><button onClick={() => openReview(delivery.id, "approved")}>Revisar</button></article>)}</section>
            <section className="cp-contact-card">
              <div className="cp-contact-icon">✉</div>
              <div className="cp-contact-copy">
                <span>Canal direto com a agência</span>
                <h3>Precisa falar com a equipe?</h3>
                <p>Envie dúvidas sobre campanhas, compartilhe informações ou alinhe os próximos passos. A conversa fica registrada aqui no seu portal.</p>
                {latestMessage && <small>Última mensagem em {dateTimeLabel(latestMessage.created_at)}</small>}
              </div>
              <button className="cp-button-primary" onClick={() => setTab("messages")}>Falar com a equipe Axon →</button>
            </section>
          </>
        )}

        {tab === "performance" && (
          <>
            <div className="cp-toolbar"><div><span className="cp-eyebrow">Análise detalhada</span><h2>Performance</h2><p>Métricas, canais, indicadores de eficiência e metas.</p></div><label>Período<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="current_month">Mês atual</option><option value="previous_month">Mês anterior</option><option value="7">Últimos 7 dias</option><option value="10">Últimos 10 dias</option><option value="15">Últimos 15 dias</option><option value="20">Últimos 20 dias</option><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 12 meses</option></select></label></div>
            <section className="cp-metrics-grid cp-metrics-detailed">
              {metricCard("Investimento", hasCurrentData ? money(totals.spend) : "—", hasCurrentData ? "Registros do período" : "Aguardando dados", null, "R$")}
              {metricCard("Alcance", hasCurrentData ? numberLabel(totals.reach) : "—", "Pessoas alcançadas, quando informado", null, "◎")}
              {metricCard("Cliques", hasCurrentData ? numberLabel(totals.clicks) : "—", "Cliques registrados", null, "↗")}
              {metricCard("CTR", percent(ctr), "Cliques ÷ impressões", null, "%")}
              {metricCard("CPC", cpc == null ? "—" : money(cpc), "Investimento ÷ cliques", null, "R$")}
              {metricCard("CPM", cpm == null ? "—" : money(cpm), "Investimento por mil impressões", null, "R$")}
            </section>
            <div className="cp-main-grid">
              <section className="cp-panel"><div className="cp-panel-heading"><div><h3>Resultado por origem</h3><p>Distribuição dos registros por plataforma ou origem informada</p></div></div>
                {sources.length === 0 ? <div className="cp-empty">As origens aparecerão quando houver dados registrados.</div> : sources.map(([source, value]) => <article className="cp-source-row" key={source}><div><b>{sourceLabel(source)}</b><span>{numberLabel(value.leads)} leads · {numberLabel(value.impressions)} impressões</span></div><strong>{money(value.spend)}</strong></article>)}
              </section>
              <section className="cp-panel"><div className="cp-panel-heading"><div><h3>Metas e progresso</h3><p>Resultados no intervalo definido para cada objetivo</p></div></div>{renderGoals()}</section>
            </div>
            <section className="cp-panel"><div className="cp-panel-heading"><div><h3>Desempenho por campanha</h3><p>Investimento e resultados associados a cada campanha</p></div></div>
              {campaignStats.length === 0 ? <div className="cp-empty">Nenhuma campanha cadastrada.</div> : <div className="cp-table-wrap"><table className="cp-table"><thead><tr><th>Campanha</th><th>Status</th><th>Orçamento previsto</th><th>Investimento registrado</th><th>Leads</th><th>CPL</th></tr></thead><tbody>{campaignStats.map(({ campaign, total, hasData: hasCampaignData }) => <tr key={campaign.id}><td><b>{campaign.name}</b><small>{campaign.channel || "Canal não informado"}</small></td><td><span className={"cp-status " + campaign.status}>{statusLabel(campaign.status)}</span></td><td>{campaign.budget == null ? "—" : money(campaign.budget)}</td><td>{hasCampaignData ? money(total.spend) : "—"}</td><td>{hasCampaignData ? numberLabel(total.leads) : "—"}</td><td>{hasCampaignData && total.leads > 0 ? money(total.spend / total.leads) : "—"}</td></tr>)}</tbody></table></div>}
              <p className="cp-footnote">Orçamento previsto é o valor cadastrado para a campanha; investimento registrado vem dos relatórios de performance.</p>
            </section>
            <section className="cp-panel cp-insights-panel"><div className="cp-panel-heading"><div><h3>Leitura de performance</h3><p>Resumo analítico calculado com os dados disponíveis</p></div></div>{insights.map((item, index) => <div className="cp-insight-row" key={index}><i>{index + 1}</i><p>{item}</p></div>)}{!hasCurrentData && <div className="cp-empty">Os indicadores serão calculados assim que a equipe registrar resultados para o período.</div>}</section>
          </>
        )}

        {tab === "campaigns" && <section className="cp-panel"><div className="cp-panel-heading"><div><span className="cp-eyebrow">Mídia e aquisição</span><h3>Campanhas da sua empresa</h3><p>Status, objetivos, canais e orçamento cadastrado pela equipe.</p></div></div><CampaignList campaigns={campaigns} snapshots={currentSnapshots} /></section>}

        {tab === "deliveries" && (
          <section className="cp-panel"><div className="cp-panel-heading"><div><span className="cp-eyebrow">Central de aprovações</span><h3>Entregas e aprovações</h3><p>Revise os materiais enviados pela equipe.</p></div></div>
            {deliveries.length === 0 ? <div className="cp-empty"><b>Nenhuma entrega por enquanto.</b><span>Quando a equipe enviar um material, ele aparecerá aqui.</span></div> : deliveries.map((delivery) => <article className="cp-delivery-card" key={delivery.id}><div className="cp-delivery-top"><span className="cp-file-icon">↗</span><span className={"cp-status " + delivery.approval_status}>{delivery.approval_status === "pending" ? "Aguardando aprovação" : delivery.approval_status === "approved" ? "Aprovada" : "Ajustes solicitados"}</span></div><h4>{delivery.title}</h4>{delivery.description && <p>{delivery.description}</p>}<small>Enviada em {dateLabel(delivery.created_at, true)}{delivery.file_name ? " · " + delivery.file_name : ""}</small>{delivery.file_url && deliverySignedUrls[delivery.id] && <a href={deliverySignedUrls[delivery.id]} target="_blank" rel="noreferrer">Visualizar material ↗</a>}{delivery.client_comment && <div className="cp-feedback"><b>Seu comentário</b><span>{delivery.client_comment}</span></div>}{delivery.approval_status === "pending" && <div className="cp-actions"><button className="cp-button-primary" onClick={() => openReview(delivery.id, "approved")}>Aprovar</button><button className="cp-button-secondary" onClick={() => openReview(delivery.id, "changes_requested")}>Solicitar ajuste</button></div>}</article>)}
          </section>
        )}

        {tab === "messages" && (
          <section className="cp-panel cp-messages-panel">
            <div className="cp-panel-heading">
              <div><span className="cp-eyebrow">Atendimento da agência</span><h3>Falar com a equipe Axon</h3><p>Este é o canal oficial para conversar com a equipe responsável pela sua conta.</p></div>
            </div>
            <div className="cp-message-instructions">
              <div><b>Use esta conversa para:</b><span>Dúvidas sobre campanhas e resultados, alinhamentos, envio de informações e próximos passos.</span></div>
              <div><b>Precisa aprovar um material?</b><span>Abra a seção Entregas e aprovações para aprovar uma peça ou solicitar alterações.</span><button type="button" onClick={() => setTab("deliveries")}>Ir para entregas →</button></div>
            </div>
            <div className="cp-message-thread-label"><b>Histórico da conversa</b><span>Somente sua empresa e a equipe responsável têm acesso a este canal.</span></div>
            <div className="cp-message-list" aria-live="polite">
              {messages.length === 0 ? (
                <div className="cp-message-empty">
                  <span>✉</span><b>Esta conversa ainda não começou.</b>
                  <p>Escreva sua primeira mensagem abaixo. A equipe poderá responder por este mesmo espaço.</p>
                  <small>Exemplo: “Gostaria de entender o resultado da campanha desta semana.”</small>
                </div>
              ) : messages.map((message) => (
                <article key={message.id} className={"cp-message " + (message.sender_user_id === userId ? "from-client" : "from-agency")}>
                  <span>{message.sender_user_id === userId ? "Você" : `Equipe ${agencyName}`}</span>
                  <p>{message.body}</p><small>{dateTimeLabel(message.created_at)}</small>
                </article>
              ))}
            </div>
            <form className="cp-message-form" onSubmit={sendMessage}>
              <label htmlFor="cp-client-message-input">Sua mensagem</label>
              <textarea id="cp-client-message-input" value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Digite sua dúvida, solicitação ou atualização…" rows={4} maxLength={5000} required />
              <div className="cp-message-form-footer"><small>Ao enviar, sua mensagem ficará registrada neste portal e será direcionada à equipe da agência.</small><button className="cp-button-primary" disabled={busy || !messageText.trim()}>{busy ? "Enviando…" : "Enviar mensagem à equipe ↗"}</button></div>
            </form>
          </section>
        )}
        <footer className="agency-footer"><span>AXON CLIENT</span><span>Workspace privado de {companyName} · Acesso protegido e dados exclusivos da sua empresa.</span></footer>
        </div>
      </main>

      {reviewingId && <div className="cp-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReviewingId(""); }}><form className="cp-review-modal" onSubmit={reviewDelivery}><button className="cp-modal-close" type="button" onClick={() => setReviewingId("")}>×</button><span className="cp-eyebrow">Revisão de material</span><h3>{reviewMode === "approved" ? "Aprovar entrega" : "Solicitar ajuste"}</h3><p>{reviewMode === "approved" ? "Confirme que o material está aprovado para que a equipe possa seguir." : "Descreva com clareza o que precisa ser ajustado. A equipe receberá sua solicitação."}</p><label>Comentário {reviewMode === "changes_requested" ? "(obrigatório)" : "(opcional)"}<textarea rows={4} value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={2000} placeholder="Escreva seu comentário…" required={reviewMode === "changes_requested"} /></label><div className="cp-modal-actions"><button type="button" className="cp-button-secondary" onClick={() => setReviewingId("")}>Cancelar</button><button disabled={busy} className="cp-button-primary">{busy ? "Enviando…" : reviewMode === "approved" ? "Confirmar aprovação" : "Enviar solicitação"}</button></div></form></div>}
    </div>
  );
}

function CampaignList({ campaigns, snapshots }: { campaigns: Campaign[]; snapshots: Snapshot[] }) {
  const [filter, setFilter] = useState<"ongoing" | "paused" | "closed" | "all">("ongoing");
  const ongoing = campaigns.filter((campaign) => campaign.status === "active" || campaign.status === "planning" || campaign.status === "draft");
  const paused = campaigns.filter((campaign) => campaign.status === "paused");
  const closed = campaigns.filter((campaign) => campaign.status === "completed" || campaign.status === "cancelled");
  const visible = filter === "ongoing" ? ongoing : filter === "paused" ? paused : filter === "closed" ? closed : campaigns;

  if (!campaigns.length) return <div className="cp-empty"><b>Sem campanhas cadastradas.</b><span>Quando uma campanha for registrada para sua empresa, ela aparecerá aqui.</span></div>;
  return (
    <div className="cp-campaign-list">
      <div className="cp-campaign-list-head">
        <div className="cp-campaign-list-copy"><strong>{campaigns.length} {campaigns.length === 1 ? "campanha cadastrada" : "campanhas cadastradas"}</strong><span>Consulte o objetivo, status e os indicadores disponíveis em cada campanha.</span></div>
        <div className="cp-campaign-filter" role="group" aria-label="Filtrar campanhas">
          <button className={filter === "ongoing" ? "active" : ""} onClick={() => setFilter("ongoing")}>Em andamento ({ongoing.length})</button>
          <button className={filter === "paused" ? "active" : ""} onClick={() => setFilter("paused")}>Pausadas ({paused.length})</button>
          <button className={filter === "closed" ? "active" : ""} onClick={() => setFilter("closed")}>Encerradas ({closed.length})</button>
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Todas ({campaigns.length})</button>
        </div>
      </div>
      {visible.length === 0 ? <div className="cp-campaign-empty-filter">Não há campanhas nesta categoria. Selecione outro filtro para consultar o histórico.</div> : (
        <div className="cp-campaign-grid-v2">{visible.map((campaign) => {
          const related = snapshots.filter((item) => item.campaign_id === campaign.id);
          const total = aggregate(related);
          const period = campaign.start_date || campaign.end_date
            ? [campaign.start_date ? dateLabel(campaign.start_date) : "Início não informado", campaign.end_date ? dateLabel(campaign.end_date) : "Sem data final"].join(" · ")
            : "Período não informado";
          return (
            <article className="cp-campaign-card-v2" key={campaign.id}>
              <div className="cp-campaign-top"><span className="cp-campaign-brand">◈ {campaign.channel || "Campanha"}</span><small className={"cp-status " + campaign.status}>{statusLabel(campaign.status)}</small></div>
              <h4>{campaign.name}</h4>
              <p className="cp-campaign-objective">{campaign.objective || "Objetivo não informado"}{campaign.description ? " · " + campaign.description : ""}</p>
              <div className="cp-campaign-kpis">
                <div className="cp-campaign-stat"><span>Orçamento previsto</span><b>{campaign.budget == null ? "—" : money(campaign.budget)}</b></div>
                <div className="cp-campaign-stat"><span>Investimento registrado</span><b>{related.length ? money(total.spend) : "—"}</b></div>
                <div className="cp-campaign-stat"><span>Leads registrados</span><b>{related.length ? numberLabel(total.leads) : "—"}</b></div>
                <div className="cp-campaign-stat"><span>Conversões</span><b>{related.length ? numberLabel(total.conversions) : "—"}</b></div>
              </div>
              <div className="cp-campaign-dates">{period}</div>
            </article>
          );
        })}</div>
      )}
    </div>
  );
}
