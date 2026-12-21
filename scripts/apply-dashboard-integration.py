#!/usr/bin/env python3
"""Apply the small AXON AI navigation/content integration to AgencyDashboard.tsx."""
from pathlib import Path
import sys

TARGET = Path("src/app/axon-client/_components/AgencyDashboard.tsx")


def replace_once(content: str, old: str, new: str, label: str) -> str:
    count = content.count(old)
    if count != 1:
        raise RuntimeError(f"Expected exactly one match for {label}; found {count}. No file was written.")
    return content.replace(old, new, 1)


def main() -> int:
    if not TARGET.is_file():
        print(f"File not found: {TARGET}. Run this script from the repository root.", file=sys.stderr)
        return 2

    original = TARGET.read_text(encoding="utf-8")
    updated = original

    updated = replace_once(
        updated,
        'import TasksWorkspace from "./TasksWorkspace";\n',
        'import TasksWorkspace from "./TasksWorkspace";\nimport AxonAIChat from "./AxonAIChat";\n',
        "component import"
    )
    updated = replace_once(
        updated,
        'type Section = "overview" | "clients" | "tasks" | "campaigns" | "performance" | "integrations" | "deliveries" | "messages" | "prospecting";',
        'type Section = "overview" | "ai" | "clients" | "tasks" | "campaigns" | "performance" | "integrations" | "deliveries" | "messages" | "prospecting";',
        "Section union"
    )
    updated = replace_once(
        updated,
        '  { id: "overview", label: "Visão geral", icon: "⌂" },\n',
        '  { id: "overview", label: "Visão geral", icon: "⌂" },\n  { id: "ai", label: "AXON AI", icon: "✧" },\n',
        "navigation item"
    )
    updated = replace_once(
        updated,
        ': section === "clients" ? "Cadastre clientes e gerencie o acesso ao portal individual."',
        ': section === "ai" ? "Analise a operação com dados reais e ferramentas de consulta restritas à sua agência." : section === "clients" ? "Cadastre clientes e gerencie o acesso ao portal individual."',
        "section description"
    )
    updated = replace_once(
        updated,
        '          {error && <div className="axon-error" role="alert">{error}</div>}\n',
        '          {error && <div className="axon-error" role="alert">{error}</div>}\n\n          {section === "ai" && <AxonAIChat agencyName={agencyName} />}\n',
        "AXON AI dashboard panel"
    )

    TARGET.write_text(updated, encoding="utf-8")
    print(f"Updated {TARGET} successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
