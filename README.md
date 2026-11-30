# AwaazSetu
### Your Voice. Your Proof. Your Case.

A voice-first grievance companion for India's gig workers *(Worker Grievance Case Wallet)*.

> **Category:** Livelihoods and Small Business · **Event:** Scaler × Wispr Flow Hackathon (Round 2)  
> **Repository:** https://github.com/GajjelaVasudev/worker-grievance-case-wallet · **Default Branch:** `main`

---

## 1. Product Identity

**AwaazSetu** is a mobile-first, installable Progressive Web App (PWA) and FastAPI case wallet that helps delivery partners, ride-hailing drivers, and gig workers in India turn spoken payout disputes into verified, structured case records—and stay in control from initial recording through evidence organization, external filing, follow-ups, and final outcome tracking.

- **Who it helps:** Gig, delivery, and ride-hailing workers across platforms such as Swiggy, Zomato, Rapido, Uber, and others (MVP focused on payment and incentive discrepancies).
- **How voice helps:** Workers speak naturally in Indian languages or code-mixed Hinglish (`saaras:v4`), review and edit transcripts, dictate missing ticket/order answers (`SpeechRecognition`), or navigate hands-free via 29 opt-in voice commands.
- **How it differs from a chatbot or complaint generator:** Rather than generating one-shot text with invented numbers, AwaazSetu enforces verbatim `source_quote` grounding, preserves SHA-256 evidence hashes, flags unverified escalation channels honestly, and maintains an append-only timeline after the complaint leaves the app.
- **Demo Video:** *Coming soon — walkthrough video will be linked here when recorded.*
- **Run Locally in 1 Command:** [`docker compose up --build`](#10-quick-start) → open [http://localhost:3000](http://localhost:3000) *(works without `.env` or API keys)*.

---

## 2. Problem and Solution

### The Real-World Problem
When a gig worker's payout or weekly guarantee falls short, disputes rarely fail because a worker cannot describe the issue—they fail over the days and weeks that follow:
- Spoken accounts in regional languages or Hinglish stay locked in informal calls and chats without structured amounts, dates, or scheme names.
- Payout screenshots, incentive offers, and order IDs remain scattered across phone galleries with no categorization or integrity checksums.
- Workers hit automated support dead ends, lose track of ticket reference numbers, and have no durable log of follow-ups or escalations.
- Generic AI text generators risk fabricating unstated rupee amounts or pointing workers to unverified support contacts.

### AwaazSetu's Solution
AwaazSetu provides a **worker-controlled grievance wallet**:
1. Captures voice notes (`<=30s`) or manual text and transcribes via **Sarvam AI** only with explicit consent.
2. Extracts structured fields via **Google Gemini** strictly anchored to verbatim `source_quote` evidence and checked by deterministic Python grounding rules.
3. Highlights missing details in plain language and lets workers clarify them by typing, recording audio, or per-field browser voice dictation.
4. Locks worker-confirmed case details, hashes uploaded screenshots/PDFs with SHA-256, surfaces verified vs. unverified routing honestly, and logs external submissions, replies, follow-ups, escalations, and final outcomes on an append-only timeline.

---

## 3. Why This Matters

Indian platform and gig workers operate like micro-entrepreneurs managing shifting incentives, fuel costs, deductions, and variable payouts, yet often lack structured administrative tools to defend their earnings:
- **Income Protection:** Captures exact disputed amounts, expected payouts, incentive periods, and trip/order context while screenshots and memory are still fresh.
- **Documentation Equity:** Converts regional or code-mixed speech into clean structured records paired with verifiable files without requiring legal expertise or a desktop computer.
- **Livelihoods & Small Business Alignment:** Built to preserve worker agency and auditable facts rather than making unverified promises of automatic recovery.

---

## 4. Product Capabilities

| Capability | What Is Implemented in AwaazSetu |
| :--- | :--- |
| **Voice Reporting & ASR** | Browser `MediaRecorder` capture (`<=30s`, `<=10 MB`) or audio upload (`webm`, `wav`, `mp3`, `ogg`, `opus`, `mp4`, `m4a`, `flac`, `aac`), validated via `ffprobe`/`ffmpeg`; consent-gated Sarvam AI (`saaras:v4`, `codemix`) transcription; editable transcript saved separately from immutable `raw_transcript`. |
| **Grounded AI Extraction** | Consent-gated Google Gemini (`gemini-3.6-flash`) extraction using strict JSON Schema (`PAYMENT_EXTRACTION_JSON_SCHEMA`); every extracted value requires a verbatim `source_quote` verified by `api/app/voice/grounding.py`. |
| **Missing-Detail Clarification** | Plain-language natural prompts (no internal field keys shown) for missing incentive names, order/trip IDs, support contacts, and ticket IDs; supports typing, clarification voice clips, or browser `SpeechRecognition` (`en-IN`) dictation; skippable and non-blocking. |
| **Case Review & Confirmation** | Side-by-side review of extracted fields and verbatim quotes; explicit worker confirmation (`Confirm & Build Case`); post-confirmation amendments recorded on the timeline. |
| **Evidence Wallet** | Categorized checklist (`payout_summary`, `incentive_offer`, `order_or_trip_records`, `support_communication`, `other`); magic-byte MIME validation (`PNG`, `JPEG`, `WEBP`, `PDF`, max 10 MB); UUID local storage with SHA-256 checksums. |
| **Honest Routing Registry** | PostgreSQL routing registry surfacing the verified statutory **SAMADHAN** portal while explicitly flagging unverified platform routes (Swiggy, Uber, Rapido) as *"Route requires verification"*. |
| **External Submission & Timeline** | Copyable summary packet; worker-logged external submissions (channel, timestamp, reference ID, notes, optional linked proof); append-only timeline tagging `System-recorded`, `Evidence-backed submission`, `Worker-reported`, and `Worker-recorded outcome`. |
| **Follow-Ups & Outcomes** | Milestone logging for acknowledgements, replies, follow-ups, and escalations; 4 explicit outcomes (`Resolved`, `Partially Resolved`, `Rejected`, `Unresolved`) with recovered amount and notes. |
| **Opt-In Voice Navigation** | Strictly off by default; requires privacy disclosure opt-in; 29 allowlisted commands across 6 categories; `MicCoordinator` waits for `SpeechRecognition.onend` before handing the mic to `MediaRecorder`; sensitive commands (`Confirm my case details`, `Delete this recording`) require manual confirmation clicks; interactive onboarding guide (`Help me`). |
| **Keyless & Privacy Controls** | Boots cleanly with zero `.env` or API keys (`"API key not set"` surfaced transparently); Service Worker (`web/public/sw.js`) caches static app shell only and never caches `/api/*`. |

---

## 5. Voice-First User Journey

### Illustrative Example *(fictional demonstration scenario, not field-study data)*
> A delivery worker explains: *"My weekly guarantee on Swiggy was supposed to be ₹4,500, but I only received ₹3,900. There is a ₹600 shortfall for last week's rain incentive."*

```mermaid
flowchart TD
    A["1. Home Dashboard"] --> B["2. Record Grievance (<=30s) or Manual Entry"]
    B --> C{"Explicit Consent & Sarvam Key?"}
    C -->|"Yes"| D["3a. Sarvam Transcription + Worker Review/Edit"]
    C -->|"No"| E["3b. Manual Transcript Entry"]
    D --> F["4. Gemini Extraction (Consent-Gated) + Grounding Check"]
    E --> F
    F --> G["5. Guided Clarification (Text / Voice Clip / Mic Dictation)"]
    G --> H["6. Case Review & Explicit Worker Confirmation"]
    H --> I["7. Evidence Wallet (Categorized Uploads + SHA-256)"]
    I --> J["8. Routing View (Verified SAMADHAN vs. Unverified Flags)"]
    J --> K["9. Worker Submits Externally & Logs Reference + Proof"]
    K --> L["10. Timeline Updates (Ack / Reply / Follow-Up / Escalation / Outcome)"]
```

### Step-by-Step Implemented Workflow
1. **Worker records a grievance:** Opens the voice recorder (or clicks *Start a new complaint* / speaks *"Start recording"* with opt-in voice nav) and records a short explanation (`₹4,500` expected vs `₹3,900` received), or types directly if skipping audio.
2. **Sarvam transcribes when configured:** With explicit worker consent and a configured `SARVAM_API_KEY`, `saaras:v4` transcribes the clip. Without a key, the worker types the transcript manually.
3. **Gemini extracts structured details when configured:** After the worker approves the transcript and grants consent, `gemini-3.6-flash` extracts platform, expected/actual/disputed amounts, period, and scheme details with verbatim `source_quote` citations verified deterministically.
4. **Worker reviews and corrects extracted information:** In Case Review, the worker inspects each extracted field alongside its quote, resolves any multi-recording conflicts, and edits anything inaccurate.
5. **Missing information is clarified via voice or manual input:** Missing fields (such as incentive scheme name, order/trip IDs, support contact history, or ticket number) can be answered by typing, recording a clarification clip, or using per-field browser `SpeechRecognition` dictation with mandatory review before saving—or skipped without blocking.
6. **Worker confirms the case:** The worker explicitly confirms the case snapshot, creating an auditable baseline for evidence and tracking.
7. **Worker adds supporting evidence:** Uploads payout screenshots, incentive offer banners, trip logs, or support chat screenshots/PDFs; the backend validates magic bytes and records a SHA-256 checksum for each file.
8. **AwaazSetu displays routes and verification status:** Shows curated routing information, clearly marking platform contacts that `requires_verification` separately from the verified statutory **SAMADHAN** portal link.
9. **Worker records an external submission:** Using a copyable case summary, the worker submits their complaint outside AwaazSetu on the chosen portal/channel, then returns to log the channel, date, reference number, notes, and optional supporting proof file. AwaazSetu does **not** submit complaints automatically to platforms or government portals.
10. **Worker tracks responses, follow-ups, and outcomes:** Logs acknowledgements, replies, follow-up attempts, escalations, and one of four final outcomes (`Resolved`, `Partially Resolved`, `Rejected`, `Unresolved`). AwaazSetu preserves the record and does **not** promise or guarantee payout recovery.

---

## 6. Genuine Application Screenshots

> **Screenshot Capture Status (Verified Honestly):** Live browser screenshots could **not** be captured automatically in this environment because Chrome remote debugging (`DevToolsActivePort`) and local Playwright/Chromium automation were unavailable during inspection. We have **not** substituted Google Stitch design mockups as live screenshots or fabricated images.

Once running locally via `docker compose up --build` at [http://localhost:3000](http://localhost:3000) using fictional demonstration data (such as the ₹4,500 vs ₹3,900 scenario, with no personal worker info or API keys), capture genuine screenshots into `docs/screenshots/` using these target filenames:

| Priority View | Planned Documentation Path | Status |
| :--- | :--- | :--- |
| 1. Home Screen | `docs/screenshots/01-home.png` | *Pending manual/live browser capture* |
| 2. Voice Recorder & Grievance Input | `docs/screenshots/02-voice-recorder.png` | *Pending manual/live browser capture* |
| 3. Case Extraction & Review | `docs/screenshots/03-case-review.png` | *Pending manual/live browser capture* |
| 4. Evidence Wallet | `docs/screenshots/04-evidence-wallet.png` | *Pending manual/live browser capture* |
| 5. Progress Timeline & Outcome | `docs/screenshots/05-progress-timeline.png` | *Pending manual/live browser capture* |

*(UI Design Reference: The Lilac Meadow frontend layout was implemented from Google Stitch design references stored in [`design/stitch/lilac-meadow/`](design/stitch/lilac-meadow/); those files are design mockups, not screenshots of the running app.)*

---

## 7. What Makes AwaazSetu Different

| Dimension | Basic Complaint Generators / Chatbots | AwaazSetu (Worker Grievance Case Wallet) |
| :--- | :--- | :--- |
| **Lifecycle Continuity** | Stops after generating one complaint draft | Tracks capture, clarification, review, evidence, routing, external submission, follow-ups, escalations, and final outcomes |
| **Hallucination Guardrails** | Free-form text that can guess missing amounts | JSON Schema + verbatim `source_quote` + deterministic Python grounding verification (`api/app/voice/grounding.py`) |
| **Evidence Organization** | Unorganized phone screenshots | Checklist categories + magic-byte MIME validation + SHA-256 upload checksums |
| **Routing Honesty** | Often fabricates escalation emails or implies legal certainty | Verified statutory **SAMADHAN** portal reference + explicit *"Route requires verification"* flags for unverified platform contacts |
| **Provenance Separation** | Blurs system facts and external replies | Separates `System-recorded`, `Evidence-backed submission`, `Worker-reported`, and `Worker-recorded outcome` (`platform_receipt_confirmed: false`) |
| **Keyless Resilience** | Breaks without LLM/ASR keys | Starts cleanly with zero API keys; all core case, manual entry, evidence, routing, and timeline flows remain usable |

---

## 8. AI and Voice Technology

AwaazSetu uses **three distinct processing paths** plus deterministic backend validation—every core workflow stays usable even when cloud AI or browser speech APIs are unavailable:

| Path | Technology / Model | Scope & Processing Behavior | Behavior When Unavailable / Unconfigured |
| :--- | :--- | :--- | :--- |
| **1. Recorded Audio ASR** | **Sarvam AI** (`saaras:v4`, `codemix` mode, `POST https://api.sarvam.ai/speech-to-text`) | Consent-gated transcription of validated `<=30s` audio recordings across 22 Indian languages + English | UI reports `"API key not set"`; recording still saves locally and worker enters/edits transcript manually |
| **2. Structured Extraction** | **Google Gemini** (`gemini-3.6-flash`, `PAYMENT_EXTRACTION_JSON_SCHEMA`) | Consent-gated extraction strictly from the worker-approved transcript; verified by deterministic `grounding.py` checks | Worker enters or edits structured case details directly in Case Review |
| **3. Browser Voice Nav & Dictation** | **Browser Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) | Client-side opt-in navigation (`29` allowlisted commands across `6` categories) and single-utterance `en-IN` per-field dictation | Manual buttons, onboarding guide, and text inputs remain available on every screen |

### Language Support Distinction
- **Recorded audio transcription (Sarvam `saaras:v4`):** Supports 22 Indian languages and English (`codemix` mode) when `SARVAM_API_KEY` is configured.
- **Browser per-field dictation:** Configured for `en-IN` (`SpeechRecognition` language setting) and depends on browser/OS speech-engine support.
- **Voice navigation commands & full UI:** Voice navigation matches the 29 English allowlisted commands (and variants), and the application interface copy is currently in English. Full regional-language UI translation is on the future roadmap.

---

## 9. Architecture

### Tech Stack
- **Frontend:** React `18.3.1`, TypeScript `5.6.3`, Vite `5.4.11`, Tailwind CSS `3.4.15`, installable PWA (`manifest.webmanifest` + app-shell `sw.js`), served by **Nginx** (`client_max_body_size 15m`, proxying `/api/` to `http://api:8000/api/`).
- **Backend:** **FastAPI** (`0.2.0`), SQLAlchemy + psycopg, Pydantic v2, `ffprobe` / `ffmpeg` stream validation.
- **Database & Local Storage:** **PostgreSQL 16** (`postgres:16-alpine`) + persistent Docker volume `evidence_data` mounted at `/data/evidence`.
- **Orchestration:** **Docker Compose** (`db`, `api`, `web`).

### System Architecture

```mermaid
flowchart LR
    W["Worker Browser (React 18 + PWA)"] -->|"Opt-in Nav Commands & en-IN Dictation"| WS["Browser Web Speech API"]
    W -->|"Static App Shell Cache Only"| SW["Service Worker (Bypasses /api/*)"]
    W -->|"HTTP :3000"| NX["Nginx (:80, /api/ Proxy)"]
    NX -->|"REST + Multipart Uploads"| API["FastAPI Backend (:8000)"]
    API -->|"Cases, Timeline, Checksums & Routing"| DB["PostgreSQL 16"]
    API -->|"Case-Scoped UUID Files (ffprobe + SHA-256)"| FS["Local Volume (/data/evidence)"]
    API -->|"Consent-Gated <=30s Audio"| SAR["Sarvam AI STT (saaras:v4)"]
    API -->|"Consent-Gated Approved Transcript"| GEM["Google Gemini (gemini-3.6-flash)"]
```

### Repository Structure

```text
├── api/                         # FastAPI service, SQLAlchemy models, adapters, pytest suite
│   ├── app/
│   │   ├── adapters/            # Sarvam ASR & Gemini LLM adapters
│   │   ├── api/                 # /api/health, /api/capabilities, cases, voice, clarification
│   │   ├── cases/               # Case lifecycle, confirmation, amendments, evidence, timeline
│   │   ├── routing/             # Deterministic matcher & verified_routes.json
│   │   ├── storage/             # ffprobe/ffmpeg audio validator & SHA-256 LocalStorageService
│   │   └── voice/               # Transcription, extraction, grounding, clarification engine
│   └── tests/                   # 56 pytest tests across 12 test modules
├── web/                         # React + TypeScript + Tailwind PWA frontend
│   ├── public/                  # manifest.webmanifest, sw.js, icons
│   ├── src/components/          # Workflow views + VoiceNavigationBar + VoiceOnboardingGuide
│   ├── src/voice/               # MicCoordinator, 29-command registry, dictation, nav helpers
│   └── tests/                   # 41 Node.js TypeScript tests across 10 files
├── design/stitch/lilac-meadow/  # Original Google Stitch UI design references (mockups)
├── docker-compose.yml           # Multi-service PostgreSQL 16 + FastAPI + Nginx stack
└── .env.example                 # Complete safe-default environment template
```

---

## 10. Quick Start

### Prerequisites
- **Docker**
- **Docker Compose** (`docker compose`)

### 1. Start Without Any `.env` or API Keys
No `.env` file or cloud API keys are required:

```bash
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

### 2. Confirm the Application Started Cleanly
- Check container status: `docker compose ps` (all three services `db`, `api`, `web` should show `healthy`).
- Probe the health endpoint: [http://localhost:3000/api/health](http://localhost:3000/api/health) — returns HTTP `200` with `{"status": "ok", "database": "ok", "storage": "ok", ...}`.
- Probe provider status: [http://localhost:3000/api/capabilities](http://localhost:3000/api/capabilities) — reports `"key_not_set"` safely when no keys are configured.

### 3. What Works Without Sarvam or Gemini Keys
- **Requires keys:** Cloud Sarvam audio transcription (`saaras:v4`) and cloud Gemini structured extraction (`gemini-3.6-flash`). When absent, the UI transparently displays `"API key not set"`.
- **Fully usable without keys:** Recording/saving audio notes locally, manual transcript entry, manual case creation/editing, missing-detail clarification (typing or supported browser dictation), case confirmation, SHA-256 evidence uploads, verified/unverified routing view, external submission tracking, append-only timeline milestones, outcome tracking, and opt-in browser voice navigation.

### 4. Optional Cloud AI Keys via `.env.example`
1. Copy the template:
   ```bash
   cp .env.example .env
   ```
2. Set `ASR_PROVIDER=sarvam` with `SARVAM_API_KEY=...` and/or `LLM_PROVIDER=gemini` with `GEMINI_API_KEY=...` in `.env`.
3. Rebuild and restart:
   ```bash
   docker compose up --build
   ```

### 5. Inspect Logs & Stop Containers
```bash
# Follow API and web logs
docker compose logs -f api web

# Stop containers (preserves pg_data and evidence_data volumes)
docker compose down
```

### Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Port `3000` already in use | Another local app is bound to `:3000` | Set `APP_PORT=3001` in `.env` (or stop the conflicting process) and re-run `docker compose up --build`. |
| `api` or `web` stays `starting` / unhealthy | Initial Postgres initialization or stale build cache | Run `docker compose logs -f db api` to inspect migrations, or run `docker compose up --build --force-recreate`. |
| Voice navigation or field mic button unavailable | Browser lacks `SpeechRecognition` or mic permission denied | Use Chromium/Chrome/Edge with microphone permission granted, or use the manual text/button inputs available on every screen. |
| `"API key not set"` banner in Recorder/Review | `ASR_PROVIDER`/`LLM_PROVIDER` set to `none` or keys omitted | Expected in keyless mode; use manual transcript/fields, or configure `.env` from `.env.example`. |

---

## 11. Environment Configuration

Every variable referenced by `Settings` (`api/app/core/config.py`) and `docker-compose.yml` is documented in [`.env.example`](.env.example) with safe non-secret defaults:

| Variable | Default (`.env.example`) | Purpose |
| :--- | :--- | :--- |
| `APP_NAME` | `Worker Grievance Case Wallet` | FastAPI application title/settings label |
| `APP_PORT` | `3000` | Host port mapped to Nginx (`web`) |
| `APP_ENV` | `development` | Runtime environment label |
| `PUBLIC_DEMO_MODE` | `false` | Switches default local wallet profile if enabled |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `wallet` / `wallet` / `grievance_wallet` | Local PostgreSQL 16 credentials for Docker Compose |
| `DATABASE_URL` | `postgresql+psycopg://wallet:wallet@db:5432/grievance_wallet` | Backend SQLAlchemy connection string |
| `EVIDENCE_STORAGE_DIR` | `/data/evidence` | Private container path for case-scoped files |
| `MAX_UPLOAD_MB` | `10` | Max file size in MB for evidence and audio uploads |
| `MAX_AUDIO_DURATION_SECONDS` | `30` | Max validated audio clip duration in seconds |
| `ASR_PROVIDER` | `none` | Cloud ASR provider (`none` \| `sarvam`) |
| `SARVAM_API_KEY` | `your-sarvam-api-key-here` | Optional Sarvam API key (never committed) |
| `SARVAM_STT_MODEL` / `SARVAM_STT_MODE` | `saaras:v4` / `codemix` | Sarvam STT model and code-mixed transcription mode |
| `LLM_PROVIDER` | `none` | Cloud LLM extraction provider (`none` \| `gemini`) |
| `GEMINI_API_KEY` | `your-gemini-api-key-here` | Optional Gemini API key (never committed) |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Gemini model ID for JSON Schema extraction |

---

## 12. Testing

### Automated Checks

1. **Backend Test Suite (inside Docker API container):**
   ```bash
   docker compose exec -T api pytest -v
   ```
   Covers health/capabilities, keyless mode, case/draft/confirmation/amendments, `ffprobe`/`ffmpeg` audio validation, Sarvam/Gemini adapter mocking, grounding consistency checks, clarification queueing, routing audit rules, and post-submission lifecycle (`api/tests/`).

2. **Frontend Unit & Workflow Tests (Node.js TypeScript runner):**
   ```bash
   cd web
   node --experimental-strip-types --test tests/clarificationHelpers.test.ts tests/extractionHelpers.test.ts tests/fieldDictation.test.ts tests/postSubmission.test.ts tests/pwaManifest.test.ts tests/voiceCommands.test.ts tests/voiceHelpers.test.ts tests/voiceOnboarding.test.ts tests/voiceWorkflow.test.ts tests/workflowNavigation.test.ts
   ```
   Covers clarification helpers, extraction error mapping, `MicCoordinator` handover, field dictation controller, post-submission milestone/outcome builders, PWA manifest checks, 29 voice command matching, onboarding persistence, and navigation transitions (`web/tests/`).

3. **Production Build & Compose Validation:**
   ```bash
   cd web && npm run build
   docker compose config --quiet
   ```

### Automated vs. Manual Browser Boundary
- Automated suites test API endpoints, database state, file/audio validation, grounding logic, TypeScript workflow/state modules, and production builds.
- Live hardware microphone capture (`MediaRecorder`), live Chromium `SpeechRecognition` voice navigation/dictation, PWA installability, and visual browser walkthroughs at [http://localhost:3000](http://localhost:3000) require manual browser verification.

---

## 13. Privacy, Security and Consent

### Evidence & Audio Integrity Checking (Accurate Scope)
- When saving uploaded evidence or audio files, `LocalStorageService` validates magic bytes (`PNG`, `JPEG`, `WEBP`, `PDF`) or `ffprobe`/`ffmpeg` streams, computes a **SHA-256 checksum** (`hashlib.sha256`), and records it in PostgreSQL (`EvidenceItem.sha256_hash` / `VoiceRecording.sha256_hash`) and timeline snapshot metadata.
- **What this verifies:** Allows checking a stored/downloaded file against the exact SHA-256 digest recorded at upload time and keeps an ordered event log of case actions.
- **What this does not guarantee:** The app does **not** perform automatic re-hashing on download, external timestamping, or cryptographic tamper-proofing against direct root access to the host filesystem or PostgreSQL database.

### Consent, Local Storage & Deletion Behavior
- **Explicit Consent Gates:** Backend services enforce `consent_granted=True` before calling Sarvam AI (`api/app/voice/transcription.py`), and enforce both `consent_granted=True` and `transcript_approved_by_worker=True` before calling Google Gemini (`api/app/voice/extraction.py`).
- **Worker Review & Confirmation:** Extracted values remain unconfirmed drafts until the worker explicitly confirms the case.
- **Case-Isolated Storage & Deletion:** Files are stored under UUID keys scoped per case (`resolve_case_scoped_path`). Workers can delete individual voice recordings (`DELETE /api/cases/{case_id}/voice/{recording_id}`), individual evidence files (`DELETE /api/cases/{case_id}/evidence/{evidence_id}`), or an entire case (`DELETE /api/cases/{case_id}`), which removes the corresponding stored files from local disk. Deletion of individual evidence/recordings appends a removal event to the timeline.
- **App-Shell Caching Only:** `web/public/sw.js` strictly skips caching `/api/*` endpoints, case records, transcripts, audio, and evidence.
- **Third-Party Processing Disclosures:** AwaazSetu does **not** provide end-to-end encryption or zero-retention guarantees on external APIs:
  - When consented and enabled, recorded audio is sent to **Sarvam AI** and approved transcript text is sent to **Google Gemini** (note: Google's Gemini free tier may permit inputs to be used for product improvement per provider terms).
  - Browser `SpeechRecognition` (opt-in voice navigation and per-field dictation) is processed by the user's browser/vendor speech service, outside AwaazSetu's backend control, with browser/OS availability and privacy differences.

---

## 14. Grievance Routing Limitations

Curated routing behavior in `api/app/routing/data/verified_routes.json` and `api/app/routing/matcher.py`:
- **Platform Support Contacts Are Not Verified Escalation Channels:** Entries for **Swiggy**, **Uber**, and **Rapido** are explicitly marked `requires_verification` and downgraded in API responses because public consumer/general terms do not establish verified delivery/driver payout-dispute escalation procedures or SLAs. **Zomato** currently has no verified platform escalation route in the registry.
- **SAMADHAN Portal Reference:** The Ministry of Labour & Employment **SAMADHAN Portal** (`https://samadhan.labour.gov.in`, Tier 3 statutory route) is a verified official government portal reference for workman wage and industrial disputes. **However**, statutory eligibility for app-based gig/platform engagements depends on legal classification and individual case facts.
- **No Auto-Filing or Legal Advice:** AwaazSetu surfaces links and caveats only; it does not provide legal advice, establish statutory eligibility, automatically submit complaints, or promise recovery (`platform_receipt_confirmed: false`).

---

## 15. Research and Sources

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

## 16. Go-To-Market Strategy *(Hypotheses)*

*These reflect post-hackathon product hypotheses rather than existing partnerships or commercial metrics:*
- **Distribution via Worker Collectives & Hubs:** Introduce AwaazSetu through gig-worker unions, rider hubs, and legal-aid clinics where peers share escalation guides and evidence checklists.
- **Zero-Friction Trust Model:** Keep local case documentation free, account-optional, and consent-explicit so workers can adopt it immediately during a live payout dispute.
- **Sustainability Hypothesis:** Pursue institutional deployment via labour-advocacy grants, union/NGO case-management workspaces, or pro-worker legal-aid partners rather than charging workers per case.

---

## 17. Future Roadmap *(Planned, Not Yet Implemented)*

1. **Verified Platform Escalation Directory:** Partner with worker collectives and legal researchers to verify official platform nodal officer / grievance channels.
2. **Full Vernacular UI Localization:** Translate interface copy, prompts, and onboarding screens across major Indian languages beyond speech capture.
3. **Isolated Audio Guidance (TTS):** Optional spoken playback of clarification prompts and review summaries safely sequenced with `MicCoordinator`.
4. **Expanded Grievance Categories:** Support ID blocking/deactivations, arbitrary deductions, rating disputes, and safety/insurance claims.
5. **Multi-Device Backup & Case Packet Export:** Authenticated encrypted backup and one-click PDF/ZIP grievance bundle exports containing timeline logs and SHA-256 digests.
6. **Worker-Controlled Follow-Up Reminders:** Configurable local/PWA reminders for overdue acknowledgements or escalation windows.
7. **Opt-In Collective Wage Insights:** Consented, anonymized aggregation for unions and labour clinics to surface systemic payout patterns.
8. **Offline On-Device Speech Fallback:** Explore lightweight local speech recognition models for low-connectivity areas.

---

## 18. Current Limitations

- Scoped solely to `payment_discrepancy` grievances in the MVP.
- Single local wallet scope (`DEFAULT_LOCAL_WALLET_ID`); no multi-user auth or cross-device sync yet.
- No automated submission to platform or government portals; external actions are performed and logged by the worker.
- Only **SAMADHAN** is verified in `verified_routes.json`; platform routes require verification.
- Cloud transcription (`Sarvam`) and extraction (`Gemini`) require internet and API keys; browser voice navigation/dictation depends on browser Web Speech API support.
- No background reminders or push notifications.

---

## 19. Contribution and Project Information

- **Project:** AwaazSetu *(Worker Grievance Case Wallet)* — Scaler × Wispr Flow Hackathon (Round 2)
- **Repository:** https://github.com/GajjelaVasudev/worker-grievance-case-wallet
- **Contributing:** Open an issue or branch off `main`, run the backend (`pytest`) and frontend (`node --experimental-strip-types --test`, `npm run build`) checks before opening a PR, and never commit `.env` files, API keys, audio recordings, or real worker data.
