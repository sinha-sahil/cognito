# Build Phases

## Phase Dependency Graph

```mermaid
graph LR
    P1["Phase 1<br/>Foundation"]
    P2["Phase 2<br/>Memory Service<br/>+ Storage"]
    P3["Phase 3<br/>Task Engine<br/>(Scheduler)"]
    P4["Phase 4<br/>Thinker"]
    P5["Phase 5<br/>Agent Runners"]
    P6["Phase 6<br/>LLM Service<br/>(synapse-llm)"]
    P7["Phase 7<br/>API Layer"]
    P8["Phase 8<br/>Devices +<br/>Sidecar Dispatch"]
    P9["Phase 9<br/>Dashboard"]
    P10["Phase 10<br/>Cloud Escalation"]
    P11["Phase 11<br/>Compression Pipeline"]
    P12["Phase 12<br/>Fine-tuning"]

    P1 --> P2
    P1 --> P6
    P6 --> P2
    P2 --> P3
    P3 --> P5
    P6 --> P4
    P3 --> P4
    P5 --> P4
    P3 --> P7
    P7 --> P8
    P4 --> P8
    P7 --> P9
    P5 --> P10
    P6 --> P11
    P10 --> P12
    P11 --> P12
```

---

## Phase 1 — Foundation

> Workspace setup, shared types, config, basic event loop.

**Delivers:** Compilable workspace with `synapse-common` and `synapse-core` skeleton.

**Tasks:**
- [ ] Init Cargo workspace with all crate stubs (including `synapse-thinker`)
- [ ] Define core types: `UserId`, `TaskId`, `AgentId`, `DeviceId`, `ProjectId`, `ExecutionTarget`
- [ ] Define config struct + TOML parsing (`synapse.toml`)
- [ ] Set up `tracing` with subscriber
- [ ] Scaffold `synapse-core` event loop (empty `tokio::select!` loop)
- [ ] Set up error types (`thiserror` for library crates, `anyhow` for core)
- [ ] Add CI: `cargo check`, `cargo clippy`, `cargo test`

**Exit criteria:** `cargo build` succeeds across the full workspace.

---

## Phase 2 — Memory Service + Storage

> `synapse-memory`: PostgreSQL setup (ltree + pgvector), filesystem content store, store + retrieve APIs.

**Delivers:** `synapse-memory` runs as a standalone service (REST port 3001, gRPC port 50052). Other modules call it over HTTP/gRPC — no direct DB access from any other crate.

**Tasks:**
- [ ] Set up PostgreSQL with `ltree` and `vector` (pgvector) extensions
- [ ] Define `nodes` table: `path ltree PK`, `summary`, `content_type`, `tags`, `metadata jsonb`, `content text` (inline ≤100KB), `content_refs jsonb[]` (hash, filename, media_type, size_bytes, context), `embedding vector(3072)`, timestamps
- [ ] Create indexes: GiST on `path`, HNSW on `embedding` (cosine, m=16, ef=64)
- [ ] Set up filesystem content store: `./data/content/{2-char-prefix}/{hash}.ext` (content-addressed)
- [ ] Implement `tokio-postgres` + `deadpool-postgres` connection pool
- [ ] Implement `store` endpoint: write node inline if ≤100KB text, else write to filesystem; large content always to filesystem
- [ ] Implement content extraction: binary files (image, PDF, video, audio) call `synapse-llm` Extractor; store context in `content_refs[].context`
- [ ] Implement `retrieve` endpoint: iterative LLM-navigated traversal + vector search fallback
- [ ] Implement Reasoner calls (via `synapse-llm`) for path decisions during store and traversal planning during retrieve
- [ ] Implement Embedder calls (via `synapse-llm`) for `embedding` generation on node content
- [ ] Implement Generator calls for node summary and ancestor summary updates
- [ ] Implement background verify queue: async path correctness check, duplicate detection
- [ ] Expose REST: `POST /store`, `POST /retrieve`, `GET /nodes/{path}`, `DELETE /nodes/{path}`
- [ ] Expose gRPC: `MemoryService` with Store, Retrieve, GetNode
- [ ] Integration test: store text node → verify path written in PostgreSQL, embedding generated
- [ ] Integration test: store binary file → verify content on filesystem, context in DB
- [ ] Integration test: retrieve with a natural language query → verify LLM traversal returns relevant nodes

**Exit criteria:** Other services can call `POST http://localhost:3001/store` and `POST /retrieve` and get correct results. No other crate imports `tokio-postgres` or touches the filesystem directly.

---

## Phase 3 — Task Engine (Scheduler)

> Priority queue, dependency resolution, task state machine, local dispatch. All persistence goes through `synapse-memory`.

**Delivers:** `synapse-scheduler` can enqueue tasks, resolve dependencies, manage state, and dispatch locally.

**Tasks:**
- [ ] Scheduler calls Memory service over HTTP for persistence
- [ ] Build `TaskQueue` (in-memory BTreeMap backed by Memory service calls)
- [ ] Implement dependency resolution via `memory.get_task_dependencies()`
- [ ] Implement task state machine: pending -> blocked -> assigned -> running -> done/failed
- [ ] Add retry logic (max 3 retries)
- [ ] Implement local dispatch (push task to agent via mpsc)
- [ ] Stub sidecar dispatch (will be wired in Phase 8)
- [ ] Persist task state changes via `memory.update_task_status()`
- [ ] Wire scheduler into core event loop via `mpsc`

**Exit criteria:** Integration test — create tasks with dependencies via Memory API, verify they execute in order via local dispatch.

---

## Phase 4 — Thinker

> Reasoning layer: context assembly, task decomposition, placement decisions.

**Depends on:** Phase 3 (Scheduler exists to receive plans), Phase 5 (Agents exist to run work), Phase 6 (Memory exists for context).

**Delivers:** `synapse-thinker` can analyse a request, decompose it, decide local vs. sidecar, and hand an `ExecutionPlan` to the Scheduler.

**Tasks:**
- [ ] Define `TaskPlan`, `ExecutionTarget`, `ExecutionPlan` types
- [ ] Implement context assembly (queries Memory Manager)
- [ ] Implement task analysis: single-task vs. multi-step detection
- [ ] Implement decomposition: break complex request into subtasks with dependencies
- [ ] Implement placement logic: query Device Registry for capabilities + load, match to task requirements
- [ ] Wire Thinker between Core and Scheduler via `mpsc`
- [ ] For now, decomposition uses heuristic rules (LLM-driven decomposition is a later enhancement)
- [ ] Integration test: submit complex request -> verify Thinker produces correct multi-task plan with placement

**Exit criteria:** Request "rewrite auth for project X" produces a 3-task plan with correct dependency order and placement targets.

---

## Phase 5 — Agent Runners

> Agent registration, routing, local LLM HTTP calls. All persistence through Memory.

**Delivers:** Tasks are assigned to local agents, agents call local LLMs, results returned.

**Tasks:**
- [ ] Define `Agent` trait (async `execute` method)
- [ ] Implement `LocalAgent` (calls `synapse-llm` Generator/Reasoner traits — never calls a model directly)
- [ ] Implement agent registry (HashMap of active agents + Memory service for persistence)
- [ ] Build routing logic: query Memory service for idle agents by type → pick best match
- [ ] Wire agent pool into scheduler via `mpsc`
- [ ] Implement agent lifecycle (idle -> busy -> idle, crash recovery)
- [ ] On completion: call Memory service `POST /store` to persist result
- [ ] Test with NeuroLink running (`neurolink serve` on port 3100) and `synapse-llm` configured

**Exit criteria:** Create a task, it gets routed to a local agent, synapse-llm calls NeuroLink, result stored via Memory service, task completes.

---

## Phase 6 — LLM Service (`synapse-llm`)

> Implement `synapse-llm` crate + standalone server. Four trait interfaces over NeuroLink.

**Depends on:** Phase 1 (workspace), NeuroLink running on port 3100.

**Delivers:** `synapse-llm` exposes Reasoner, Generator, Extractor, Embedder traits. REST port 3002, gRPC port 50053.

**Tasks:**
- [ ] Implement `NeuroLinkClient` — HTTP client calling `POST http://localhost:3100/api/agent/execute`
- [ ] Implement `Reasoner`: build prompt with JSON schema → call NeuroLink → parse + validate with `jsonschema` crate → retry once on failure
- [ ] Implement `Generator`: call NeuroLink → return free text
- [ ] Implement `Extractor`: send file bytes + media type → call NeuroLink (claude-sonnet-4-6) → return context + summary
- [ ] Implement `Embedder`: call NeuroLink (gemini-embedding-001) → return `Vec<f32>` (3072 dims)
- [ ] Implement `Embedder::embed_batch`
- [ ] Parse config from `synapse.toml` (`[llm]` section)
- [ ] Expose REST: `POST /api/v1/reason`, `/generate`, `/extract`, `/embed`, `/embed/batch`
- [ ] Expose gRPC: `ReasonerService`, `GeneratorService`, `ExtractorService`, `EmbedderService`
- [ ] Integration test: call each trait with a real prompt → verify NeuroLink routes to correct model

**Exit criteria:** All four traits callable from other crates. `Reasoner` validates schema and retries. `Embedder` returns 3072-dim vectors.

---

## Phase 7 — API Layer

> REST endpoints, WebSocket server, gRPC stubs. All data access through Memory.

**Delivers:** External clients can interact with the system.

**Tasks:**
- [ ] Set up Axum with router
- [ ] API handlers call Memory service over HTTP for read queries (task lists, project trees, etc.)
- [ ] Implement REST endpoints: users CRUD, tasks CRUD, projects CRUD, agents list, devices list, memory query
- [ ] Add user identification middleware (extract `UserId` from request, mechanism TBD)
- [ ] Pass `UserId` to all user-scoped Memory calls
- [ ] Add request validation + error responses
- [ ] Set up WebSocket server (Axum upgrade)
- [ ] Implement `/ws/stream` for dashboard live updates
- [ ] Implement `/ws/device` for device communication
- [ ] Add tower middleware: CORS, request logging, rate limiting
- [ ] Stub gRPC services (Tonic)
- [ ] Integration test: create task via REST, verify Thinker plans it and Scheduler runs it

**Exit criteria:** `curl` can create a task, poll its status, and see it complete.

---

## Phase 8 — Devices + Sidecar Dispatch

> Device registration, heartbeat, capability + load tracking, sidecar task execution. All persistence through Memory.

**Depends on:** Phase 7 (WebSocket server), Phase 4 (Thinker placement decisions).

**Delivers:** Sidecars connect, report capabilities, receive tasks, return results.

**Tasks:**
- [ ] Implement device registration via `memory.register_device()`
- [ ] Build in-memory device registry (HashMap + Memory persistence)
- [ ] Implement heartbeat with load reporting via `memory.update_device_heartbeat()`
- [ ] Add capability tags, `agent` tag, and device metadata
- [ ] Track `running_tasks` count per device
- [ ] Wire into core: `DeviceOnline` / `DeviceOffline` events
- [ ] Thinker queries devices via `memory.get_online_devices_with_capability()`
- [ ] Implement sidecar dispatch in Scheduler: push task via WebSocket, await result
- [ ] On sidecar result: call `memory.store_decision()` (same pipeline as local)
- [ ] Handle sidecar failure: re-dispatch locally or to another sidecar
- [ ] Integration test: sidecar connects → Thinker places a task on it → task completes via WebSocket

**Exit criteria:** Task dispatched to a sidecar device, executed there, result returned and stored via Memory.

---

## Phase 9 — Dashboard

> Web UI for observability.

**Delivers:** Visual overview of system state.

**Tasks:**
- [ ] Init SvelteKit project in `dashboard/`
- [ ] Connect to `/ws/stream` for live data
- [ ] Build views: project tree, task pipeline, agent status, device status
- [ ] Show task placement (local vs. sidecar) in task detail view
- [ ] Add memory query interface (text input -> results)
- [ ] Style it (Skeleton UI or Tailwind)

**Exit criteria:** Dashboard shows live task progress, agent activity, and device load.

---

## Phase 10 — Cloud Escalation

> Cloud LLM integration, escalation routing.

**Delivers:** Tasks that exceed local model capability are automatically sent to a cloud LLM provider.

**Tasks:**
- [ ] Implement `CloudAgent` (calls `synapse-llm` with cloud-capable model — no direct HTTP calls to providers)
- [ ] Add escalation triggers (low confidence, parse failure, explicit tag)
- [ ] Add routing fallback: local fails -> cloud
- [ ] Thinker can directly target `ExecutionTarget::Cloud` for complex tasks
- [ ] Store cloud responses via Memory service `POST /store` (same pipeline as local)
- [ ] Add cost tracking (log token usage per cloud call — NeuroLink returns usage in response)

**Exit criteria:** Task fails on local model, escalates via NeuroLink to a cloud model, completes successfully.

---

## Phase 11 — Compression Tuning

> Tune the compression + embedding pipeline that already lives inside `synapse-memory`.

**Note:** The basic compression pipeline (summarise → embed → store) was built in Phase 6 as part of `memory.store_decision()`. This phase is about making it better.

**Delivers:** Higher quality summaries, background recompression of old data.

**Tasks:**
- [ ] Tune summarisation prompts for quality vs brevity
- [ ] Add background job: periodically recompress old context snapshots with better prompts
- [ ] Add configurable compression levels (brief / standard / detailed)
- [ ] Test: agent output of 2000 tokens is stored as a 200-token summary with embedding
- [ ] Benchmark embedding throughput, tune batch sizes

**Exit criteria:** Compression quality is measurably better. Background recompression runs without issues.

---

## Phase 12 — Fine-Tuning / LoRA

> Personalise local models to your reasoning style.

**Delivers:** Models that reason more like you.

**Tasks:**
- [ ] Export decisions + node content from Memory service REST API as training data
- [ ] Format as instruction-tuning dataset
- [ ] Fine-tune with LoRA (using `unsloth` or `axolotl`)
- [ ] Evaluate against base model on your task types
- [ ] Deploy fine-tuned adapter alongside base model

**Exit criteria:** Fine-tuned model demonstrably outperforms base on your project-specific tasks.

---

## Timeline Estimate

| Phase | Effort | Can Parallel With |
|-------|--------|-------------------|
| 1. Foundation | 2-3 days | — |
| 2. Storage + Schema | 2-3 days | — |
| 3. Task Engine | 3-4 days | Phase 6 |
| 4. Thinker | 4-5 days | — |
| 5. Agent Runners | 3-4 days | Phase 6 |
| 6. LLM Service | 2-3 days | Phase 1 (parallel with Phase 2) |
| 7. API Layer | 3-4 days | — |
| 8. Devices + Sidecar | 4-5 days | Phase 9 |
| 9. Dashboard | 3-4 days | Phase 8 |
| 10. Cloud Escalation | 2-3 days | Phase 9 |
| 11. Compression | 2-3 days | Phase 10 |
| 12. Fine-Tuning | 5-7 days | — |

**Critical path:** 1 → 2+6 (parallel) → 3 → 5 → 4 → 8 (roughly 3-4 weeks for a working system with sidecar dispatch)

**Full system with fine-tuning:** 6-7 weeks
