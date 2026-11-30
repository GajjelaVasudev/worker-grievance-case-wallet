# Worker Grievance Case Wallet

> **Beyond Complaint Generation: A Worker-Controlled Grievance Management Journey**  
> **Category:** Livelihoods and Small Business · **Event:** Scaler × Wispr Flow Hackathon (Round 2)

A mobile-first, installable Progressive Web App (PWA) and FastAPI case wallet that helps gig, delivery, and ride-hailing workers in India document payment and incentive disputes by voice, review grounded structured facts, organize tamper-evident evidence, log external submissions, and track follow-ups, escalations, and final outcomes in an append-only timeline.

---

## 1. Product Identity & Problem Statement

**Target Users:** Indian gig workers, delivery partners, and ride-hailing drivers (initially focused on payment and incentive discrepancies across platforms such as Swiggy, Zomato, Rapido, Uber, and others).

### Why This Matters
When a worker's payout or weekly incentive falls short, the dispute rarely fails at writing a paragraph—it breaks down across the weeks that follow:
- Verbal details shared across mixed-language voice calls or chats are never turned into structured, verifiable facts.
- Payout screenshots, incentive banners, and order IDs stay scattered across phone galleries without order or integrity hashes.
- Workers lose track of whether they contacted in-app support, when a ticket ID was issued, or what follow-ups occurred after filing an external grievance.
- Generic AI tools often invent missing figures or fabricate complaint routes, putting workers' credibility at risk.

> **Illustrative Scenario *(fictional example, not field-study data)*:**  
> A delivery partner expects **₹4,500** under a weekly rain/minimum guarantee scheme, receives **₹3,900**, and is left with a **₹600 shortfall**. Instead of losing screenshots across WhatsApp and forgetting a verbal support promise two weeks later, the worker records a quick Hindi/Hinglish voice note, verifies the AI-extracted ₹600 shortfall against their exact spoken quote, attaches the payout screenshot with a SHA-256 hash, records their external submission reference number, and maintains a complete chronological record through final resolution.

---

# Why We Built AwaazSetu: Research and Real-World Problem Validation

> **Research Integrity Notice:** The external empirical studies, workforce estimates, and projections cited below were published by the **International Labour Organization (ILO)**, the **Institute for Human Development (IHD)**, and **NITI Aayog**. Our team did **not** conduct these studies; none of these institutions endorse AwaazSetu / Worker Grievance Case Wallet or recommend its specific software features; and we do **not** claim that this prototype has resolved the structural labour and platform governance challenges they document.

### 1. ILO (2026) — Grievance-Handling & Dispute Resolution Barriers for Platform Workers in India
- **Source *(qualitative & institutional empirical study)*:** [*Building an understanding of access to grievance-handling and labour dispute resolution mechanisms for platform workers in India*](https://doi.org/10.54394/00035694) — International Labour Organization (ILO), October 2026 (`DOI: 10.54394/00035694`, Web PDF ISBN: `978-92-2-044025-4`).
- **Scope & Key Findings:** Examining ride-hailing, delivery, and home-based platform work across six Indian cities (**Ahmedabad, Bengaluru, Delhi, Hyderabad, Mumbai, and Thiruvananthapuram**), the report documents structural obstacles platform workers face when contesting disputes:
  - **Payment and incentive disputes:** Frequent grievances stem from opaque payout changes, delayed disbursements, commission adjustments, unexplained deductions, and unpaid or clawed-back incentives.
  - **Impersonal internal app support:** Platform-controlled chat bots, ticketing workflows, and call centers frequently leave workers at automated dead ends without clear resolution authority.
  - **Power asymmetry, fear of retaliation & procedural fairness challenges:** Because internal redress operates within platform-managed systems, the report documents structural power asymmetries, workers' fear of retaliation, concerns around sudden account deactivation or opaque algorithmic decisions, and limited procedural fairness in internal appeals.
  - **Weak external redress alignment:** Traditional labour dispute frameworks built around standard employment contracts struggle to address algorithmic management, deactivation disputes, and fragmented evidentiary trails.

### 2. NITI Aayog (2022) — Historical Workforce Estimates vs. Future Projections
- **Source *(national policy estimates & projections)*:** [*India's Booming Gig and Platform Economy: Perspectives and Recommendations on the Future of Work*](https://www.niti.gov.in/sites/default/files/2022-06/25th%20June_Final%20_%20Report_27062022.pdf) ([Policy Brief PDF](https://www.niti.gov.in/sites/default/files/2023-06/Policy_Brief_India%27s_Booming_.Gig_and_Platform_Economy_27062022.pdf)) — NITI Aayog, June 2022.
- **Historical Estimates (2020–21):** NITI Aayog *estimated* **7.7 million (77 lakh)** workers engaged in India's gig and platform economy in 2020–21 (~1.5% of the total workforce / ~2.6% of the non-agricultural workforce), distributed across medium-skilled (~47%), low-skilled (~31%), and high-skilled (~22%) roles.
- **Future Projections (2029–30):** The report *projects* the gig workforce could expand to **23.5 million (2.35 crore)** workers by 2029–30 (~4.1% of total livelihoods / ~6.7% of the non-agricultural workforce), recommending extended social security under the *Code on Social Security, 2020*, improved worker enumeration, and stronger safety nets.
- **Methodological Caveat:** Both the 2020–21 figure (historical estimate) and the 2029–30 figure (forward projection) are macro-level policy estimates/projections derived from secondary labour-force datasets rather than direct platform-worker censuses.

### 3. ILO (2024) — Informality, Earnings Vulnerability & Institutional Gaps in India
- **Source A *(labour market analysis)*:** [*India Employment Report 2024: Youth employment, education and skills*](https://www.ilo.org/publications/india-employment-report-2024-youth-employment-education-and-skills) — ILO & Institute for Human Development (IHD), March 2024 (`ISBN: 978-92-2-040583-3`). As broader **national labour-market context** for India's overall workforce (not gig workers alone), the report notes that roughly **82%** of all workers are in the informal sector and nearly **90%** are informally employed, alongside stagnant earnings and digital-literacy gaps among youth. Against this national backdrop, it observes that expanding gig and platform work in India largely operates as a modern extension of **informal work**, typically lacking formal contracts or social security protection.
- **Source B *(institutional & employer-dialogue report)*:** [*Expansion of the Gig and Platform Economy in India: Opportunities for Employer and Business Member Organizations*](https://www.ilo.org/publications/expansion-gig-and-platform-economy-india-opportunities-employer-and) — ILO (ACTEMP, with AIOE & EFI), April 2024. Referencing NITI Aayog's 7.7 million (2020–21 estimate) to 23.5 million (2029–30 projection) trajectory, the study examines how rapidly scaling digital platforms challenge traditional employer-employee regulation and create nascent governance gaps around income security and worker welfare.

### 4. Research-to-Product Mapping

*The mapping below distinguishes published research context from our own team's independent product design decisions; none of the cited reports prescribe or endorse AwaazSetu's specific implementation.*

| Published Finding / Documented Context | Our Team's Design Response in AwaazSetu (Worker Grievance Case Wallet) |
| :--- | :--- |
| **Wage, deduction & incentive disputes** (ILO 2026) | Scoped our MVP on `payment_discrepancy` with multilingual voice capture (`saaras:v4`), verbatim `source_quote` extraction (`gemini-3.6-flash`), and deterministic number/platform grounding (`api/app/voice/grounding.py`). |
| **Automated support dead ends & lost context** (ILO 2026) | Separated worker-editable transcripts from raw ASR output, added plain-language prompts for missing ticket/order details, and locked confirmed case snapshots alongside copyable summaries. |
| **Evidence gaps during opaque reviews** (ILO 2026) | Built a categorized Evidence Wallet for screenshots and PDFs with magic-byte MIME validation and SHA-256 integrity hashes. |
| **Fragmented & unclear external dispute channels** (ILO 2026; ILO 2024) | Implemented a curated routing table surfacing the verified statutory **SAMADHAN** portal while flagging unverified platform channels as *"Route requires verification"* instead of guessing escalation links. |
| **National informality & digital-literacy context** (NITI Aayog 2022; ILO/IHD 2024) | Designed a mobile-first PWA with `codemix` voice reporting, opt-in 29-command voice navigation, per-field `SpeechRecognition` dictation, and zero-login / zero-API-key manual fallbacks. |
| **Opaque post-filing status & procedural fairness concerns** (ILO 2026) | Created a worker-owned append-only timeline recording external submissions, acknowledgements, replies, follow-ups, escalations, and 4 outcomes (`Resolved`, `Partially Resolved`, `Rejected`, `Unresolved`) outside platform apps. |

### 5. Central Product Hypothesis
**Workers need a persistent, worker-controlled grievance journey—spanning initial voice documentation, verifiable evidence preservation, honest routing, external submission logging, follow-up tracking, and outcome closure—rather than disconnected, one-shot complaint generators.** Built as an early-stage prototype informed by this hypothesis, AwaazSetu aims to keep case memory, evidence integrity, and escalation history in the worker's own hands regardless of how unresponsive an internal ticketing channel becomes.

---

## 2. Complete MVP Features

### A. Voice-First Grievance Reporting & Sarvam Transcription
- **Audio Capture & Upload:** Record up to **30 seconds** (max **10 MB**) directly in the browser via `MediaRecorder`, or upload existing audio (`webm`, `wav`, `mp3`, `ogg`, `opus`, `mp4`, `m4a`, `flac`, `aac`). Uploaded streams are validated server-side with `ffprobe`/`ffmpeg`.
- **Consent-Gated Multilingual ASR:** Audio is sent to **Sarvam AI** (`saaras:v4`, `codemix` mode, supporting 22 Indian languages + English) **only after explicit worker consent**.
- **Multiple Voice Notes & Editable Transcripts:** Workers can attach multiple ordered audio notes (`recording_order`), inspect `raw_transcript` vs `worker_edited_transcript`, and delete recordings via explicit confirmation.

### B. Grounded Structured Extraction (Google Gemini)
- Extracts structured fields (`platform`, `disputed_amount`, `expected_payment_amount`, `actual_payment_amount`, `relevant_period`, `work_completed`, `incentive_scheme_name`, `work_city`, `prior_ticket_id`, `previous_support_contacts`, `support_responses`) from the worker-approved transcript using **Google Gemini** (`gemini-3.6-flash`) with strict JSON Schema output.
- **Anti-Hallucination Grounding:** Every extracted value carries a `source_quote` and is checked deterministically (`api/app/voice/grounding.py`) so the model cannot calculate unstated shortfalls or invent platform names not spoken by the worker.

### C. Missing-Detail Detection & Guided Clarification
- **Plain-Language Prompts:** Never exposes raw backend keys (`incentive_scheme_name`, etc.); instead highlights genuinely missing details with clear, human-readable questions:
  - *"What was the name of the incentive scheme or guarantee?"*
  - *"Do you have any order IDs or trip IDs related to the missed payment?"*
  - *"Have you contacted platform support about this issue? If yes, when?"*
  - *"Do you have a support ticket number?"*
- **Three Input Modes:** Answer missing details by typing, recording a clarification voice note (transcribed via Sarvam when enabled), or tapping the per-field microphone button for **browser `SpeechRecognition` (`en-IN`) dictation** with mandatory worker review before saving.
- **Non-Blocking Progress:** Shows completion progress (e.g., *"2 of 4 details completed"*), supports *"Skip this question"* / *"I don't know"*, and lets workers confirm cases without blocking on optional fields they do not have.

### D. Case Review & Worker Confirmation
- Side-by-side review of extracted figures, verbatim `source_quote` provenance, and manual edits before locking an official case snapshot (`Confirm & Build Case`).
- Post-confirmation edits remain possible through an explicit **amendment flow** that preserves an audit entry on the case timeline.

### E. Evidence Wallet (SHA-256 Integrity)
- Categorized payment discrepancy checklist: **Payout Summary**, **Incentive Offer**, **Order or Trip Records**, **Support Communication**, and **Other**.
- Server-side **magic-byte MIME validation** (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`; max 10 MB), UUID-keyed private local storage, and **SHA-256 checksum** generation and download verification.

### F. Grievance Routing & Verification Caveats
- Curated PostgreSQL routing registry (`api/app/routing/data/verified_routes.json`).
- **Verified Statutory Channel:** Surfaces the Ministry of Labour & Employment **SAMADHAN Portal** (`https://samadhan.labour.gov.in`, Tier 3 statutory route) when applicable.
- **Honest Unverified Route Handling:** Platform-specific routes (Swiggy, Zomato, Uber, Rapido) marked `requires_verification` are flagged transparently as **"Route requires verification"** instead of guessing or fabricating official escalation emails/URLs.

### G. External Submission Tracking
- Copy a structured case summary packet to paste into external forms, then return to log the real submission: channel used, submission timestamp, ticket/reference ID, worker notes, and optional supporting proof file stored directly in the Evidence Wallet.
- Cleanly distinguishes `worker_reported_submission` from `evidence_backed_submission`, while keeping `platform_receipt_confirmed: false` because external receipt cannot be cryptographically verified by the app.

### H. Grievance Progress Timeline
- Chronological **append-only timeline** visually tagged by provenance:
  - **System-recorded** (case creation, confirmation, amendments, file hashes)
  - **Evidence-backed submission** (external submission logged with attached proof)
  - **Worker-reported** (external submission, acknowledgements, responses, follow-ups, escalations)
  - **Worker-recorded outcome** (final resolution state)

### I. Follow-Up, Acknowledgement, Response & Escalation Tracking
- Dedicated milestone logging for platform/portal acknowledgements, subsequent replies, worker follow-ups, and escalations to statutory channels—all appended with timestamps and notes without overwriting prior history.

### J. Outcome Tracking
- Explicit closure and outcome recording across four worker-reported outcomes:
  - **Resolved**
  - **Partially Resolved**
  - **Rejected**
  - **Unresolved**
- Captures recovered payout amount (when applicable) and resolution notes.

### K. Opt-In Voice Navigation & Guided Onboarding
- **Off by Default:** Requires explicit privacy disclosure acceptance before activating browser `SpeechRecognition`.
- **29 Allowlisted Commands** across 6 categories (`navigation`, `recording`, `clarification`, `case_management`, `evidence`, `privacy`) with deterministic microphone handoff (`MicCoordinator` waits for `SpeechRecognition.onend` before `MediaRecorder` acquires the microphone).
- **Sensitive Action Guardrails:** Commands like *"Confirm my case details"* and *"Delete this recording"* never auto-submit—they open confirmation prompts requiring a manual click.
- **First-Time Onboarding Guide:** Interactive step-by-step guide and *"Help me"* command sheet storing only a boolean dismissal flag (`localStorage`), with zero transcript persistence.

### L. Privacy, Consent & Worker Control
- Boots cleanly with **zero `.env` file and zero cloud API keys** (`"API key not set"` surfaced transparently with full manual workflows intact).
- Privacy-preserving Service Worker (`web/public/sw.js`) caches only static app-shell assets and **strictly bypasses all `/api/*` requests**, private case data, audio clips, transcripts, and evidence files.

---

## 3. Product Differentiation

| Dimension | Typical Complaint Text Generators | Worker Grievance Case Wallet |
| :--- | :--- | :--- |
| **Workflow Scope** | One-shot complaint drafting | Connected end-to-end journey: voice capture → clarification → evidence wallet → routing → external submission → follow-ups → outcome |
| **AI Guardrails** | Unconstrained generation that can invent numbers | Strict JSON Schema + verbatim `source_quote` + deterministic Python grounding verification |
| **Evidence Integrity** | Unorganized gallery files | Categorized checklist + magic-byte validation + SHA-256 digests |
| **Routing Honesty** | Often hallucinates support URLs or promises legal outcomes | Verified statutory SAMADHAN route + explicit *"Route requires verification"* flags for unverified platform channels |
| **Post-Submission Lifecycle** | Stops after text generation | Append-only timeline separating worker-reported, evidence-backed, and system-recorded events through 4 outcome states |
| **Keyless / Offline Resilience** | Fails completely without LLM keys | Boots with zero API keys; manual transcript entry, editing, evidence, routing, and timeline remain functional |

### Five Core Design Principles
1. **Quote-Grounded Facts:** Numbers and platforms must trace back to spoken or worker-entered evidence—never silent estimation.
2. **Worker-in-the-Loop Agency:** Nothing is transcribed, extracted, confirmed, amended, or deleted without explicit worker action.
3. **Honest Provenance:** External submissions and acknowledgements are clearly labeled as worker-reported (`platform_receipt_confirmed: false`) rather than pretending third-party API verification exists.
4. **Strict Mic Ownership:** Voice navigation, field dictation, and grievance/clarification audio recording never contend silently for the microphone.
5. **Graceful Degradation:** Every stage has a working manual path when cloud keys or browser speech APIs are unavailable.

---

## 4. AI & Technology Responsibilities

| Component | Technology / Model | Exact Responsibility in the System | Fallback When Unavailable |
| :--- | :--- | :--- | :--- |
| **Recorded Voice ASR** | **Sarvam AI** (`saaras:v4`, `codemix`) via `POST https://api.sarvam.ai/speech-to-text` | Consent-gated transcription of validated `<=30s` Indian multilingual / Hinglish audio clips | `"API key not set"` shown transparently; worker enters or edits transcript manually |
| **Structured Extraction** | **Google Gemini** (`gemini-3.6-flash`) with `PAYMENT_EXTRACTION_JSON_SCHEMA` | Extracts structured fields + verbatim `source_quote` pairs strictly from approved transcript | Worker fills or edits draft case fields directly in Case Review |
| **Grounding Verification** | **Deterministic Python** (`api/app/voice/grounding.py`) | Verifies extracted amounts (including Devanagari & word numbers) and platform names appear consistently in `source_quote` / transcript | Always runs locally on backend |
| **Voice Nav & Field Dictation** | **Browser Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) | Client-side recognition for 29 allowlisted navigation commands and single-utterance `en-IN` missing-detail dictation | Navigation buttons, onboarding sheet, and manual text inputs available everywhere |
| **Core Workflow & Integrity** | **FastAPI + PostgreSQL 16 + Nginx + React PWA** | `MicCoordinator`, `ffprobe`/`ffmpeg` audio validation, SHA-256 evidence storage, clarification state, statutory routing, append-only timeline | Runs self-contained via Docker Compose |

> **Browser Speech API Note:** Browser `SpeechRecognition` relies on Chromium/browser-vendor speech support and typically routes audio through the browser's speech service rather than Sarvam AI. Sarvam AI is used exclusively for consent-gated recorded grievance/clarification audio uploads.

---

## 5. System Architecture & User Journey

### Tech Stack
- **Frontend:** React `18.3.1`, TypeScript `5.6.3`, Vite `5.4.11`, Tailwind CSS `3.4.15`, installable PWA (`manifest.webmanifest` + app-shell `sw.js`), served via **Nginx** (`client_max_body_size 15m`, `/api/` proxy).
- **Backend:** **FastAPI** (`0.2.0`), SQLAlchemy + psycopg, Pydantic v2, `ffprobe` / `ffmpeg`.
- **Database & Storage:** **PostgreSQL 16** (`postgres:16-alpine`) + local persistent evidence/audio volume (`evidence_data` -> `/data/evidence`).
- **Infrastructure:** Multi-container **Docker Compose** (`db`, `api`, `web`).

### Architecture Overview

```mermaid
flowchart LR
    W["Worker Mobile/Desktop Browser (React 18 + PWA)"] -->|"Opt-in Commands & Dictation"| WS["Browser Web Speech API"]
    W -->|"Static App Shell Only"| SW["Service Worker (No /api Cache)"]
    W -->|"HTTP :3000 -> Nginx Reverse Proxy"| NX["Nginx (:80, /api/ Proxy)"]
    NX -->|"REST + Multipart Uploads"| API["FastAPI Backend (:8000)"]
    API -->|"Metadata, Timeline & Routing"| DB["PostgreSQL 16"]
    API -->|"UUID Files + ffprobe + SHA-256"| FS["Local Evidence & Audio Volume"]
    API -->|"Consent-Gated Audio (saaras:v4)"| SAR["Sarvam AI STT"]
    API -->|"JSON Schema Extraction (gemini-3.6-flash)"| GEM["Google Gemini API"]
```

### End-to-End Worker Journey

```mermaid
flowchart TD
    A["1. Home Dashboard"] --> B["2. Record Audio (<=30s) or Manual Draft"]
    B --> C{"Explicit Consent & Sarvam Key?"}
    C -->|"Yes"| D["3a. Sarvam ASR Transcript + Worker Edit"]
    C -->|"No"| E["3b. Manual Transcript Entry"]
    D --> F["4. Gemini Extraction + Grounding Check"]
    E --> F
    F --> G["5. Guided Clarification (Missing Fields: Text / Voice / Mic Dictation)"]
    G --> H["6. Case Review & Explicit Worker Confirmation"]
    H --> I["7. Evidence Wallet (Categorized Uploads + SHA-256)"]
    I --> J["8. Grievance Routing (Verified SAMADHAN / Unverified Flags)"]
    J --> K["9. External Submission (Ref ID + Optional Proof File)"]
    K --> L["10. Append-Only Progress Timeline (Ack / Reply / Follow-Up / Escalation)"]
    L --> M["11. Record Outcome (Resolved / Partially Resolved / Rejected / Unresolved)"]
```

### UI Design References *(Google Stitch — Lilac Meadow)*
The mobile-first **Lilac Meadow** PWA interface was implemented from approved Google Stitch screen designs stored in [`design/stitch/lilac-meadow/`](design/stitch/lilac-meadow/). *(Shown below are the Stitch UI reference PNGs used during implementation, not automated live browser captures.)*

| Home Wallet | Voice Recorder | Case Review | Progress Timeline |
| :---: | :---: | :---: | :---: |
| ![Home](design/stitch/lilac-meadow/01-home.png) | ![Voice Recorder](design/stitch/lilac-meadow/02-voice-recorder.png) | ![Case Review](design/stitch/lilac-meadow/04-case-review.png) | ![Progress Timeline](design/stitch/lilac-meadow/10-grievance-progress-timeline.png) |

### Repository Layout

```text
├── api/                         # FastAPI backend, SQLAlchemy models, adapters, tests
│   ├── app/
│   │   ├── adapters/            # Sarvam ASR (saaras:v4) & Gemini LLM (gemini-3.6-flash)
│   │   ├── api/                 # /api/health, /api/capabilities, cases, voice, clarification
│   │   ├── cases/               # Case lifecycle, confirmation, amendments, timeline service
│   │   ├── routing/             # Verified routing matcher & curated registry JSON
│   │   ├── storage/             # ffprobe/ffmpeg audio validator & SHA-256 file store
│   │   └── voice/               # Transcription, extraction, grounding, clarification engine
│   └── tests/                   # Backend pytest suite (56 tests across 12 test modules)
├── web/                         # React + TypeScript + Tailwind PWA frontend
│   ├── public/                  # manifest.webmanifest, privacy-safe sw.js, PWA icons
│   ├── src/
│   │   ├── components/          # 11-screen Lilac Meadow workflow views + VoiceNavigationBar
│   │   └── voice/               # MicCoordinator, 29-command matcher, dictation, routing/nav helpers
│   └── tests/                   # Frontend TypeScript test suite (41 tests across 10 files)
├── design/stitch/lilac-meadow/  # Approved Google Stitch design specs, HTML, and PNG references
├── docker-compose.yml           # Postgres 16 + FastAPI API + Nginx Web stack
└── .env.example                 # Documented runtime defaults & optional Sarvam/Gemini settings
```

---

## 6. Alignment With Hackathon Theme (Livelihoods and Small Business)

Indian platform and gig workers operate like micro-entrepreneurs managing shifting incentives, fuel expenses, deductions, and opaque payouts, yet lack affordable administrative tools to defend their earnings:
- **Income Protection:** Captures exact shortfall amounts, incentive guarantee periods, and order/trip context while memories and app screenshots are still fresh.
- **Documentation Equity:** Bridges regional / mixed-language speech (`codemix` ASR + voice-assisted missing-detail prompts) into clean English structured records suitable for formal grievance portals.
- **No Unverified Claims:** We do not publish unmeasured impact percentages or savings statistics—every architectural choice prioritizes auditable records so workers can advocate for themselves with real evidence.

---

## 7. MVP Limitations & Honest Product Boundaries

- **Single Case Category in MVP:** Currently scoped to `payment_discrepancy` grievances; account deactivations, safety incidents, and non-payment penalties are not yet modeled.
- **No Automated Third-Party Filing:** The app does **not** submit complaints directly to Swiggy, Zomato, Uber, Rapido, or SAMADHAN via APIs. Workers submit externally and record their reference numbers and proof inside the wallet (`platform_receipt_confirmed: false`).
- **Platform Route Verification Status:** Only the statutory **SAMADHAN** portal (`https://samadhan.labour.gov.in`) is marked `verified` in `verified_routes.json`. Platform-specific channels remain marked `requires_verification` and display *"Route requires verification"* until verified.
- **Single Local Wallet Scope:** Runs with a default local wallet (`DEFAULT_LOCAL_WALLET_ID`); multi-user authentication, cloud sync, and cross-device login are outside MVP scope.
- **Optional Cloud Dependencies:** Cloud Sarvam ASR and Gemini extraction require valid API keys and internet connectivity; without them, the app displays `"API key not set"` and operates via manual text workflows.
- **Browser Speech Dependencies:** Opt-in voice navigation and per-field microphone dictation require browser `SpeechRecognition` support (e.g., Chromium/Chrome/Edge with microphone permissions) and are unavailable in browsers without Web Speech API support.
- **No Background Reminders or Push Alerts:** Follow-up reminders and escalation schedules are worker-initiated rather than background-scheduled.

---

## 8. Planned Future Roadmap *(Not Yet Implemented)*

1. **Verified Platform Escalation Directory:** Partner with worker collectives and legal researchers to verify and version-track official platform nodal officer / grievance channels.
2. **Full Vernacular UI Localization:** Translate all UI labels, clarification prompts, and onboarding screens across major Indian languages beyond speech input.
3. **Isolated Audio Guidance (TTS):** Optional spoken playback of clarification prompts and confirmation summaries strictly sequenced with `MicCoordinator`.
4. **Expanded Grievance Categories:** Support ID blocking / sudden deactivation, arbitrary deductions, rating disputes, and accident/insurance claims.
5. **Multi-Device Backup & Case Packet Export:** Authenticated encrypted backup plus single-click PDF/ZIP grievance bundle exports containing timeline logs and SHA-256 verification manifest.
6. **Worker-Controlled Follow-Up Reminders:** Configurable calendar/PWA reminders for overdue platform acknowledgement or statutory escalation windows.
7. **Opt-In Collective Wage Insights:** Anonymized, worker-consented aggregation for unions and labour clinics to spot systemic payout errors.
8. **Offline On-Device Speech Fallback:** Explore lightweight local speech recognition models for low-connectivity zones.

---

## 9. Go-To-Market & Product Expansion *(Hypotheses)*

*The following represent post-hackathon product hypotheses rather than existing partnerships or commercial traction:*
- **Distribution via Worker Collectives & Hubs:** Introduce the wallet through delivery-rider hubs, gig-worker unions, and legal-aid clinics where peers share screenshots and escalation steps.
- **Zero-Friction Trust Adoption:** Keep core local documentation free, account-optional, and consent-explicit so workers can try the tool immediately on a real payout shortfall.
- **Sustainability Hypothesis:** Support deployment via labour-advocacy grants, union/NGO institutional case-management portals, or pro-worker legal-aid partnerships rather than charging workers per grievance.

---

## 10. Setup & Running Instructions

### Option A: Zero-`.env` / Zero-Key Quick Start (Recommended for Evaluation)

No `.env` file or paid API keys are needed to boot PostgreSQL, FastAPI, and the React PWA:

```bash
docker compose up --build
```

- **App URL:** [http://localhost:3000](http://localhost:3000)
- **Health Check:** [http://localhost:3000/api/health](http://localhost:3000/api/health) (returns `{"status": "ok", "database": "ok", "storage": "ok", ...}`)
- **Capabilities Check:** [http://localhost:3000/api/capabilities](http://localhost:3000/api/capabilities)

In keyless mode, the UI clearly indicates `"API key not set"` for cloud ASR/LLM while allowing full manual draft creation, editing, missing-detail clarification, case confirmation, SHA-256 evidence upload, routing preview, external submission logging, timeline tracking, and outcome recording.

### Option B: Optional Cloud AI Setup (Sarvam AI + Google Gemini)

1. Copy the template file:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` and configure whichever cloud provider(s) you want to enable:
   ```dotenv
   ASR_PROVIDER=sarvam
   SARVAM_API_KEY=your-actual-sarvam-key
   SARVAM_STT_MODEL=saaras:v4
   SARVAM_STT_MODE=codemix

   LLM_PROVIDER=gemini
   GEMINI_API_KEY=your-actual-gemini-key
   GEMINI_MODEL=gemini-3.6-flash
   ```
3. Rebuild and start the stack:
   ```bash
   docker compose up --build
   ```

### Stop Services

```bash
docker compose down
```

*(Add `-v` only if you want to remove the `pg_data` and `evidence_data` Docker volumes.)*

---

## 11. Testing & Verification

### Automated Verification Commands

All automated checks below were executed directly against this codebase:

1. **Backend Test Suite (FastAPI, Storage, Grounding, Clarification, Routing, Post-Submission):**
   ```bash
   docker compose exec -T api pytest -v
   ```
   - **Verified result:** `56 passed` across `api/tests/` (`test_phase1.py` through `test_phase4_post_submission.py`).

2. **Frontend Unit & State-Machine Tests (Node.js TypeScript runner):**
   ```bash
   cd web
   node --experimental-strip-types --test tests/clarificationHelpers.test.ts tests/extractionHelpers.test.ts tests/fieldDictation.test.ts tests/postSubmission.test.ts tests/pwaManifest.test.ts tests/voiceCommands.test.ts tests/voiceHelpers.test.ts tests/voiceOnboarding.test.ts tests/voiceWorkflow.test.ts tests/workflowNavigation.test.ts
   ```
   - **Verified result:** `41 passed, 0 failed` across 10 test files.

3. **Frontend Production Build & Docker Compose Validation:**
   ```bash
   cd web && npm run build
   docker compose config --quiet
   ```
   - **Verified result:** Vite production bundle built cleanly (`dist/`) and `docker-compose.yml` validated with exit code `0`.

### Automated vs. Manual Verification Boundary
- **Automated coverage:** Backend API integration, DB persistence, audio/evidence validation, SHA-256 integrity, deterministic grounding, clarification priority rules, routing verification flags, post-submission milestones/outcomes, frontend state/navigation/dictation/command-matching logic, and PWA manifest/SW checks.
- **Manual browser checks (not claimed as headless-automated CI):** Live desktop/mobile Chrome microphone hardware acquisition (`MediaRecorder`), live browser `SpeechRecognition` command & dictation recognition, PWA browser install prompts, and interactive layout walkthroughs at [http://localhost:3000](http://localhost:3000).
