# AXON PROSPECT INTELLIGENCE

## Product charter

AXON PROSPECT is the agency's internal commercial-intelligence operating system. It is not a lead scraper, a generic chatbot, or a thin CRM add-on. Its job is to turn a commercial objective into a bounded research mission, coordinate specialist capabilities, preserve evidence, qualify opportunities, recommend the next best action, and learn from verified commercial outcomes.

The existing Central Comercial remains the system of record for prospect companies, pipeline stages, activities, and follow-ups. AXON PROSPECT adds an intelligence and orchestration layer over that foundation; it must not create a parallel lead database.

## Product outcomes

1. Find real companies that match a defined ideal customer profile (ICP).
2. Understand each company's public business context and digital acquisition path.
3. Identify evidence-backed opportunities relevant to Axon's services.
4. Rank opportunities with explainable dimensions and explicit confidence.
5. Prepare contextual social-selling strategies rather than generic cold messages.
6. Coordinate work as auditable missions and specialist steps.
7. Learn from actual replies, meetings, proposals, wins, losses, and objections.

## Architecture principles

- **Evidence before claims:** every material company or market claim must have a source URL, observation timestamp, source type, and confidence/verification status.
- **Facts, hypotheses, and recommendations stay separate:** the UI and persisted output must never blur these categories.
- **No invented contactability:** phone is not assumed to be WhatsApp; role and identity are never inferred from company ownership or social proximity.
- **One source of truth for leads:** axon_internal_prospect_leads, axon_internal_prospect_activities, and axon_internal_prospect_tasks remain authoritative for CRM state.
- **Owner-only by default:** all missions, runs, evidence, intelligence, approvals, and learnings are restricted by RLS to axon_client_is_owner(agency_id).
- **Server-derived tenancy:** browser payloads never choose agency_id; server context resolves it from the authenticated Supabase user.
- **Bounded autonomy:** research and recommendations can be automated; external communications, publishing, exports, and sensitive CRM changes require an explicit approval record and later an execution adapter.
- **No fake agents:** a specialist is a named capability with defined inputs, outputs, and boundaries. A registry entry is not represented as an active model worker until its tool adapter and tests exist.
- **No private chain-of-thought storage:** store decisions, concise reasoning summaries, sources, metrics, and outcomes—not hidden model reasoning.
- **Idempotency and auditability:** future workers must checkpoint each step, cap retries, avoid duplicate lead creation, and record safe failure codes.

## Specialist topology

| Specialist | Responsibility | Required output |
|---|---|---|
| Orchestrator | Plans and coordinates the mission | bounded plan and execution summary |
| Market Intelligence | Maps segments and geography | market snapshot and limitations |
| Lead Research | Finds and validates companies | candidates and source records |
| Company Intelligence | Builds company dossiers | confirmed facts and open questions |
| Digital Presence | Audits public channels and conversion paths | observed signals and gaps |
| Competitor Intelligence | Compares public positioning | comparable competitor matrix |
| Opportunity Scoring | Ranks fit and confidence | explainable score breakdown |
| Social Selling | Plans context-based relationship actions | conversation angles and sequence |
| Growth Learning | Finds patterns in CRM outcomes | candidate learning with sample size |
| Quality Assurance | Audits evidence and output quality | accepted/rejected items and limitations |

Specialists are coordinated through a deterministic mission plan in v1. Each specialist will receive only the input required for its task and only the tools explicitly assigned to it. The orchestrator cannot grant itself broader database access.

## Mission lifecycle

draft -> planned -> queued -> running -> awaiting_review -> completed

Failures and operator decisions may transition a mission to failed, paused, or cancelled. Each execution creates a versioned run. Runs contain an immutable plan snapshot and ordered steps so later changes to the registry do not rewrite historical intent.

The first foundation release persists missions, run plans, specialist steps, evidence, company intelligence, approval requests, and candidate learnings. It creates plans; it does **not** yet execute a background research worker. Execution adapters are a separate implementation milestone.

## Research and evidence lifecycle

1. Discover a candidate from a permitted public source.
2. Normalize company identity and check duplicates against the existing CRM.
3. Store only the minimum public business data needed for commercial qualification.
4. Save source-specific evidence in axon_internal_prospect_evidence.
5. Mark each claim as confirmed, needs review, disputed, or stale.
6. Generate a company dossier and score only from available evidence.
7. Re-check time-sensitive claims before using them in a new outreach recommendation.

Search snippets are leads for investigation, not proof. Public social content can provide context for a respectful interaction, but it does not imply consent to receive automated marketing messages.

## Opportunity scoring model

The first scoring model is intentionally multi-dimensional. It must report each dimension and confidence separately rather than output an unexplained “hot lead” label.

Suggested dimensions (weights are configurable per ICP playbook in a later release):

- ICP fit: segment, business model, geography, size, and service suitability.
- Observable opportunity: public evidence of gaps in digital presence, conversion, offer clarity, or demand capture.
- Commercial potential: plausible service scope and recurring need, with assumptions marked.
- Reachability: confirmed public business contact channels and source quality.
- Evidence confidence: freshness, source authority, and corroboration.

The final score is a prioritization aid, not a probability of purchase or a promise of conversion. Missing data lowers confidence; it must not be converted into a negative signal.

## Social-selling standard

Social selling is a staged relationship process, not automated engagement farming:

1. Observe public and recent context.
2. Identify a genuine subject relevant to the business.
3. Recommend a low-friction interaction.
4. Track the human action and outcome in the existing CRM activity history.
5. Suggest a next move only when the interaction context supports it.
6. Move to a direct commercial conversation when appropriate and compliant with channel rules.

The agent may draft comments, connection notes, or messages. It must not publish, follow, connect, scrape private profiles, evade platform restrictions, or send bulk outreach automatically.

## Autonomy and approval policy

| Mode | Permitted behavior |
|---|---|
| Research only | Search, validate, analyze, and report |
| Research and recommend | Also rank opportunities and prepare suggested actions |
| Internal actions with approval | Propose CRM/follow-up changes; commit only after an explicit approval gate |

External communications, public posts/comments, exports of personal data, and any paid action remain approval-gated. An approval record is necessary but not sufficient: an execution adapter must separately enforce channel permissions, consent, rate limits, and idempotency.

## Data model

- axon_internal_prospect_missions: commercial objective, scope, priority, autonomy, and lifecycle.
- axon_internal_prospect_runs: versioned run and plan snapshots.
- axon_internal_prospect_run_steps: specialist assignment, ordered state, output summary, and safe errors.
- axon_internal_prospect_evidence: source-backed observations and claims.
- axon_internal_prospect_company_intelligence: current company dossier and explainable score.
- axon_internal_prospect_approvals: explicit operator decisions for sensitive or external actions.
- axon_internal_prospect_learnings: candidate and approved commercial patterns.

The current Central Comercial remains authoritative for leads, activities, searches, import batches, and follow-up tasks. Intelligence records link to existing lead IDs using composite agency keys.

## Operational controls

- Bound each mission to at most 200 companies in the initial API contract.
- Keep mission briefs and JSON inputs size-limited.
- Add per-user/agency rate limiting before exposing high-cost research adapters.
- Add step-level timeout, retry, and token/cost budgets before enabling workers.
- Never run parallel writes against the same lead without an idempotency key.
- Keep all provider keys server-side; never store secrets in mission JSON or logs.
- Preserve source URL, observed timestamp, and a short excerpt/claim; do not mirror entire websites or private social content.
- Require QA before a run can be marked complete.
- Never promote candidate learnings to approved playbooks without human review and adequate sample size.

## Delivery roadmap

### Foundation (this release)
- Add mission/run/step/evidence/intelligence/approval/learning schema.
- Add strict owner-only RLS and server-derived workspace context.
- Add specialist registry and deterministic plan builder.
- Add owner-only API to create and list persisted missions.
- Keep execution disabled until research adapters, worker orchestration, and telemetry are ready.

### Research engine
- Build adapters for permitted public web/company sources.
- Add normalized source records, freshness, retries, and duplicate resolution.
- Implement company dossiers and digital-presence audits with evidence.

### Decision engine
- Add configurable ICP playbooks and explainable scoring.
- Implement social-selling strategy generation with evidence-grounded personalization.
- Add mission progress, review, and approval UI.

### Execution and learning
- Add durable worker queue, per-step checkpoints, budgets, backoff, and cancellation.
- Add approved internal CRM actions.
- Add outcome analytics and reviewed learning loops.

## Foundation API

- GET /api/axon-client/prospect-intelligence/missions?limit=25 lists recent missions for the authenticated owner.
- POST /api/axon-client/prospect-intelligence/missions validates the brief, builds the deterministic plan, and atomically persists the mission, run, and steps.

The API does not start an autonomous research worker. A mission in planned state is a durable plan awaiting the next execution milestone.
