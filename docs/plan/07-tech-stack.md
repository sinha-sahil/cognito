# Tech Stack

## Stack at a Glance

```mermaid
graph TB
    subgraph Language
        RUST["Rust"]
    end

    subgraph Runtime
        TOKIO["Tokio<br/>async runtime"]
    end

    subgraph Web
        AXUM["Axum<br/>HTTP + WS"]
        TONIC["Tonic<br/>gRPC"]
    end

    subgraph Storage
        PG["PostgreSQL<br/>(ltree + pgvector)"]
        FS["Filesystem<br/>(content-addressed)"]
    end

    subgraph AI
        NEUROLINK["NeuroLink<br/>(separate service)"]
        LITELLM["LiteLLM<br/>(provider proxy)"]
        GEMINI_EMBED["gemini-embedding-001<br/>(3072 dims)"]
    end

    subgraph UI
        SVELTE["SvelteKit<br/>dashboard"]
    end

    RUST --> TOKIO
    TOKIO --> AXUM
    TOKIO --> TONIC
    AXUM --> PG
    AXUM --> NEUROLINK
    NEUROLINK --> LITELLM
```

## Dependency Table

### Core (Rust)

| Crate | Purpose | Why this one |
|-------|---------|--------------|
| `tokio` | Async runtime | Industry standard, mature, everything builds on it |
| `serde` + `serde_json` | Serialization | No alternative in Rust for this |
| `toml` | Config parsing | Rust-idiomatic config format |
| `ulid` | ID generation | Sortable, timestamp-embedded, better than UUID for ordered data |
| `tracing` + `tracing-subscriber` | Structured logging | Async-aware, span-based, filterable |
| `thiserror` | Typed errors | Derive-based error types for libraries |
| `anyhow` | Ad-hoc errors | Ergonomic error handling in application code |
| `chrono` | Date/time | ISO 8601 formatting, timezone handling |

### Web / API

| Crate | Purpose | Why this one |
|-------|---------|--------------|
| `axum` | HTTP framework + WebSocket | Tokio-native, tower middleware, built-in WS upgrade |
| `tonic` | gRPC framework | Native Rust, integrates with Tokio |
| `prost` | Protobuf codegen | Required by Tonic |
| `tower` | Middleware stack | Rate limiting, timeouts, auth layers |
| `tower-http` | HTTP middleware | CORS, compression, tracing |

### Storage

| Crate / Tool | Purpose | Why this one |
|-------|---------|--------------|
| `tokio-postgres` | PostgreSQL async client | Tokio-native |
| `deadpool-postgres` | Connection pooling | Lightweight, async-compatible |
| PostgreSQL `ltree` extension | Path-based hierarchical queries | Native path type with ancestor/descendant operators — perfect for the knowledge graph |
| PostgreSQL `vector` extension (pgvector) | HNSW vector index + cosine similarity | Vector search scoped to subtrees in a single query |
| `jsonschema` | JSON Schema validation | Validate LLM structured output in Rust |

Memory uses **PostgreSQL** for the graph structure (ltree paths), embeddings (pgvector HNSW), and small content. Large text (>100KB) and all binary content (images, PDFs, video) go to the **filesystem** in content-addressed storage.

### AI / LLM

| Tool | Purpose | Why this one |
|------|---------|--------------|
| [NeuroLink](https://github.com/juspay/neurolink) | LLM gateway service | Abstracts 13+ providers (Anthropic, OpenAI, Ollama, etc.) behind one HTTP API. Provider selection, failover, streaming — handled. |
| LiteLLM | Provider proxy (behind NeuroLink) | 100+ models unified, routing + cost optimization |
| `open-fast` (MiniMax-M2.5) | Reasoning + generation model | Best balance of speed, JSON reliability, quality on benchmarks |
| `gemini-embedding-001` | Embeddings | 3072 dimensions, good semantic discrimination, batch support |
| `claude-sonnet-4-6` | Content extraction (vision) | Vision-capable, handles images/PDFs for context extraction |
| `reqwest` | HTTP client (calls NeuroLink) | Tokio-native, connection pooling |

### Dashboard

| Tool | Purpose | Why this one |
|------|---------|--------------|
| SvelteKit | Web UI framework | Fast, minimal JS, reactive |

## Infrastructure

```
Your Machine
─────────────────────────────────────────────────────
Synapse binary         port 3000 (REST), 50051 (gRPC)
Memory service         port 3001 (REST), 50052 (gRPC)
synapse-llm service    port 3002 (REST), 50053 (gRPC)
NeuroLink              port 3100
PostgreSQL             port 5432
Dashboard (dev)        port 5173
Filesystem             ./data/content/  (content-addressed store)
```

| Component | How it runs |
|-----------|-------------|
| Synapse binary | Direct execution |
| Memory service | Direct execution (standalone) |
| synapse-llm service | Direct execution (standalone) |
| NeuroLink | `neurolink serve` (Node.js) |
| PostgreSQL | System service or Docker |
| Filesystem content store | Local disk, path configured |
| Dashboard (dev) | `npm run dev` |

## Config (`synapse.toml`)

```toml
[server]
rest_port = 3000
grpc_port = 50051

[memory]
endpoint = "http://localhost:3001"   # memory service

[llm]
neurolink_endpoint = "http://localhost:3100"

[llm.reasoner]
model = "open-fast"
temperature = 0.2

[llm.generator]
model = "open-fast"
temperature = 0.3

[llm.extractor]
model = "claude-sonnet-4-6"          # vision capable

[llm.embedder]
model = "gemini-embedding-001"
dimensions = 3072

[storage]
# Memory service internal config
postgres_url = "postgresql://localhost:5432/synapse"
content_path = "./data/content"      # filesystem content store root
content_inline_max_bytes = 102400    # 100KB — above this goes to filesystem

[devices]
heartbeat_interval_secs = 5
heartbeat_timeout_secs = 15
```
