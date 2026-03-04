# Synapse — Overview

> Rust orchestrator that manages multi-project AI agents, persistent memory, and device coordination from a single machine.

## Problem

You operate across multiple orgs and projects (ecommerce, backends, marketing, finance, games). Each has nested structure. Maintaining mental context across all of them is expensive. You want a persistent, reasoning-driven AI command centre that does it for you.

## Solution

A system that:

- Holds a **dynamic knowledge graph** — LLM-navigated, path-based, grows organically from content
- **Thinks** about what needs to happen, decomposes work, and decides where to run it (local or sidecar)
- Pushes tasks to specialised AI agents (local or cloud LLMs via NeuroLink + LiteLLM)
- Tracks devices on your network and dispatches work to them
- Exposes a dashboard for observability

## High-Level Architecture

```mermaid
graph TB
    subgraph External["External Interfaces"]
        CLI["CLI"]
        DASH["Dashboard<br/>(SvelteKit)"]
        PHONE["Phone"]
        LAPTOP["Laptop"]
        TABLET["Tablet"]
    end

    subgraph Orchestrator["Synapse (Rust Binary)"]
        API["API Layer<br/>REST + gRPC + WebSocket"]
        CORE["Core<br/>Event Loop"]

        subgraph Scheduling["Scheduling Module"]
            THINKER["Thinker<br/>Reasoning + Planning"]
            SCHED["Scheduler<br/>Queue + State Machine"]
        end

        ROUTER["Agent Router"]
        DEV["Device Registry"]
    end

    subgraph Services["External Services"]
        MEM["Memory Service<br/>(REST + gRPC)"]
        LLM["synapse-llm Service<br/>(REST + gRPC)"]
        NL["NeuroLink<br/>(HTTP)"]
    end

    subgraph Storage["Storage"]
        PG["PostgreSQL<br/>(ltree + pgvector)"]
        FS["Filesystem<br/>(content-addressed)"]
    end

    subgraph Execution["Execution Targets"]
        LOCAL["Local Agents"]
        SIDECAR["Sidecar Agents<br/>(laptop, phone, tablet)"]
        CLOUD["Cloud LLM<br/>(via NeuroLink)"]
    end

    CLI --> API
    DASH --> API
    PHONE -->|WebSocket| API
    LAPTOP -->|WebSocket| API
    TABLET -->|WebSocket| API

    API --> CORE
    CORE <--> THINKER
    THINKER <--> SCHED
    THINKER --> MEM
    THINKER --> LLM
    CORE <--> DEV

    MEM --> PG
    MEM --> FS
    LLM --> NL

    SCHED -->|"local dispatch"| ROUTER
    SCHED -->|"remote dispatch<br/>via WebSocket"| SIDECAR
    ROUTER --> LOCAL
    ROUTER --> CLOUD
```

## Module Map

| Module | Purpose | Doc |
|--------|---------|-----|
| **Core** | Event loop, request routing, glue | [01-orchestrator.md](./01-orchestrator.md) |
| **Thinker** | Reasoning about what to do, task decomposition, placement decisions | [01-orchestrator.md](./01-orchestrator.md) |
| **Scheduler** | Task queue, state machine, local + sidecar dispatch | [01-orchestrator.md](./01-orchestrator.md) |
| **Agent Router** | Match tasks to agents, run inference | [03-agents.md](./03-agents.md) |
| **Memory** | Standalone knowledge graph service — LLM-navigated, path-based, PostgreSQL + filesystem | [02-memory.md](./02-memory.md) |
| **synapse-llm** | LLM interface layer over NeuroLink — Reasoner, Generator, Extractor, Embedder | [09-llm.md](./09-llm.md) |
| **Device Registry** | Track machines, heartbeat, capabilities | [04-devices.md](./04-devices.md) |
| **API Layer** | REST, gRPC, WebSocket endpoints | [05-api.md](./05-api.md) |

## Supporting Docs

| Doc | Contents |
|-----|----------|
| [07-tech-stack.md](./07-tech-stack.md) | All dependencies with rationale |
| [08-build-phases.md](./08-build-phases.md) | Phased delivery plan |
| [10-memory-prompts.md](./10-memory-prompts.md) | Memory LLM prompts and schemas |

## Crate Layout

| Layer | Crate | Depends On |
|-------|-------|------------|
| **Entry** | `synapse-api` | core |
| **Core** | `synapse-core` | thinker, scheduler, agents, devices |
| **Logic** | `synapse-scheduler` | thinker |
| | `synapse-thinker` | llm, devices |
| | `synapse-agents` | llm |
| | `synapse-devices` | — |
| **Services** | `synapse-memory` | llm, postgres, filesystem |
| | `synapse-llm` | common *(calls NeuroLink over HTTP)* |
| **Shared** | `synapse-common` | *(none — leaf dependency)* |

All inter-module communication goes through fixed interfaces (REST or gRPC). Modules are functionally independent — they can be run standalone or called as Rust crates.

## Design Principles

1. **Functionally independent modules** — each module exposes fixed interfaces (REST + gRPC + Rust crate). No tight coupling between modules.
2. **Memory is a knowledge graph** — dynamic, LLM-navigated, path-based. Not a relational schema. Grows organically from content.
3. **LLM-navigated storage and retrieval** — graph path decisions and traversal are driven by LLM reasoning, not hardcoded logic.
4. **Single user design** — one user, one graph. Global knowledge is a separate graph merged at retrieval time.
5. **Hybrid storage** — PostgreSQL (ltree + pgvector) for the graph structure and embeddings. Filesystem (content-addressed) for large/binary content.
6. **LLM via NeuroLink** — all model calls go through NeuroLink, which abstracts 13+ providers. Schema validation is done in Rust.
7. **Think then schedule** — the Thinker reasons about work before the Scheduler queues it.
8. **Push, not pull** — orchestrator assigns work. Agents never poll.
9. **Network-contained** — nothing leaves your network unless explicitly routed to a cloud provider.
