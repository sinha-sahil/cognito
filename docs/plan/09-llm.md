# LLM Crate (`synapse-llm`)

> Thin Rust interface layer over NeuroLink. Provides focused traits for reasoning, generation, extraction, and embedding. Server + SDK.

## Overview

`synapse-llm` does not implement provider integrations. It delegates all model calls to [NeuroLink](https://github.com/juspay/neurolink) — a production-ready SDK that already abstracts 13 AI providers (Anthropic, OpenAI, Google, Ollama, etc.) behind a unified API.

This crate owns:

1. **Focused interfaces** — four trait-based contracts (Reasoner, Generator, Extractor, Embedder)
2. **Structured output enforcement** — JSON schema validation on LLM responses
3. **Server exposure** — REST + gRPC endpoints wrapping the same SDK logic

It does not own: provider selection, model routing, failover, streaming internals, or API-specific quirks. NeuroLink handles all of that.

---

## Architecture

```
┌──────────────────────────────────┐
│  synapse-llm (Rust crate)        │
│                                  │
│  Traits:                         │
│    Reasoner (structured JSON)    │
│    Generator (free text)         │
│    Extractor (vision/files)      │
│    Embedder (vectors)            │
│                                  │
│  Adds:                           │
│    JSON schema in prompt         │
│    Response validation (Rust)    │
│    Retry with error correction   │
│                                  │
│  Calls NeuroLink over HTTP ──────┼──┐
│                                  │  │
│  Server: REST + gRPC             │  │
└──────────────────────────────────┘  │
                                      │
┌─────────────────────────────────────▼──┐
│  NeuroLink (separate service)          │
│                                        │
│  13 providers, 50+ file types,         │
│  streaming, failover, MCP tools        │
│  Provider selection, fallback chains   │
│  Configured endpoint in synapse.toml   │
└────────────────────────────────────────┘
```

---

## Design Principles

1. **Thin layer** — no provider-specific code in Rust. NeuroLink handles all provider abstraction.
2. **Multiple focused interfaces** — four separate traits, not one monolith. Consumers import only what they need.
3. **Structured output** — schema is injected into the prompt so the model sees it, then the response is validated in Rust using the `jsonschema` crate. Consumers always get validated structured data.
4. **Static config** — provider/model selection is configured once. Consumers never specify providers.
5. **Server + SDK** — exposed via REST, gRPC, and Rust crate. Same pattern as Memory.
6. **NeuroLink as separate service** — runs independently, not managed by the Rust binary. Endpoint configured in `synapse.toml`.
7. **Stateless calls** — no session or conversation state kept on NeuroLink. Each call is independent. Multi-step operations (e.g., iterative retrieval) pass prior context explicitly in the prompt.
8. **Shared across modules** — Thinker, Memory, and any other module that needs LLM capabilities all use this crate. Same interfaces, same NeuroLink backend.

---

## Interfaces

### Reasoner

Structured reasoning — returns validated JSON responses. Used by Memory for path decisions and traversal plans.

```rust
#[async_trait]
trait Reasoner: Send + Sync {
    async fn reason(&self, request: ReasonRequest) -> Result<ReasonResponse>;
}

struct ReasonRequest {
    instruction: String,       // what to do ("decide where to store this")
    context: String,           // supporting info (graph map, node summaries)
    input: String,             // the actual content to reason about
    schema: JsonSchema,        // expected response structure
}

struct ReasonResponse {
    raw: String,               // the raw JSON string from the model
    parsed: serde_json::Value, // validated against schema
}
```

### Generator

Free text generation — summaries, rewrites, analysis.

```rust
#[async_trait]
trait Generator: Send + Sync {
    async fn generate(&self, request: GenerateRequest) -> Result<GenerateResponse>;
}

struct GenerateRequest {
    instruction: String,
    context: String,
    input: String,
    max_tokens: Option<u32>,
}

struct GenerateResponse {
    text: String,
}
```

### Extractor

Content extraction from binary files — images, PDFs, video, audio.

```rust
#[async_trait]
trait Extractor: Send + Sync {
    async fn extract(&self, request: ExtractRequest) -> Result<ExtractResponse>;
}

struct ExtractRequest {
    data: Vec<u8>,             // raw file bytes
    media_type: String,        // "image/png", "application/pdf", etc.
    instruction: String,       // "describe what's in this image"
}

struct ExtractResponse {
    context: String,           // detailed description
    summary: String,           // one-line summary
}
```

### Embedder

Embedding generation — vectors for semantic search.

```rust
#[async_trait]
trait Embedder: Send + Sync {
    async fn embed(&self, request: EmbedRequest) -> Result<EmbedResponse>;
    async fn embed_batch(&self, requests: Vec<EmbedRequest>) -> Result<Vec<EmbedResponse>>;
}

struct EmbedRequest {
    text: String,
}

struct EmbedResponse {
    embedding: Vec<f32>,
    dimensions: usize,
}
```

---

## Configuration

Static config. Consumers never specify providers or models — they just call the trait.

```toml
[llm]
# NeuroLink runs as a separate service
neurolink_endpoint = "http://localhost:3100"

[llm.reasoner]
model = "open-fast"               # MiniMax-M2.5 — best balance of speed + JSON reliability
temperature = 0.2

[llm.generator]
model = "open-fast"
temperature = 0.3

[llm.extractor]
model = "claude-sonnet-4-6"       # vision-capable cloud model for file context extraction

[llm.embedder]
model = "gemini-embedding-001"
dimensions = 3072                 # gemini-embedding-001 output dimensions
```

Each capability maps to a different model. The consumer doesn't see any of this.

---

## Crate Structure

```
synapse-llm/
├── src/
│   ├── lib.rs              // public traits + types
│   ├── reasoner/
│   │   └── mod.rs          // Reasoner impl → calls NeuroLink
│   ├── generator/
│   │   └── mod.rs          // Generator impl → calls NeuroLink
│   ├── extractor/
│   │   └── mod.rs          // Extractor impl → calls NeuroLink
│   ├── embedder/
│   │   └── mod.rs          // Embedder impl → calls NeuroLink
│   ├── schema.rs           // JSON schema validation logic
│   ├── config.rs           // static config parsing
│   └── client.rs           // NeuroLink HTTP client
├── proto/
│   └── llm.proto           // gRPC service definitions
└── Cargo.toml
```

Each interface module is a thin wrapper: build the request, call NeuroLink, validate/parse the response, return typed result.

---

## Server Exposure

```
synapse-llm-server
├── REST
│   ├── POST /api/v1/reason       → Reasoner
│   ├── POST /api/v1/generate     → Generator
│   ├── POST /api/v1/extract      → Extractor
│   ├── POST /api/v1/embed        → Embedder
│   └── POST /api/v1/embed/batch  → Embedder (batch)
└── gRPC
    ├── ReasonerService
    ├── GeneratorService
    ├── ExtractorService
    └── EmbedderService
```

---

## Reasoner Implementation Flow

NeuroLink's HTTP server does not support schema registration or JSON Schema in requests — Zod is SDK-only. Schema enforcement is handled entirely in Rust:

```
Reasoner.reason(ReasonRequest { instruction, context, input, schema })
  │
  ├── 1. Build prompt
  │       system: instruction
  │       user: context + input + "Respond with JSON matching this schema:\n{schema_json}"
  │
  ├── 2. POST /api/agent/execute → NeuroLink
  │       { model, input: prompt, options: { temperature } }
  │
  ├── 3. Receive raw text response
  │
  ├── 4. Parse JSON (serde_json)
  │
  ├── 5. Validate against JsonSchema (jsonschema crate)
  │       if valid → return ReasonResponse { raw, parsed }
  │
  └── 6. If invalid → retry once
              user prompt += "\n\nYour response did not match the schema.\n
                              Error: {validation_error}\n
                              Respond ONLY with valid JSON."
              → repeat from step 2
              if still invalid → return Err
```

Generator, Extractor, and Embedder are simpler — no schema validation step, just call NeuroLink and return the response.

---

## How Memory Uses It

Memory imports the traits from this crate. At startup, it receives configured implementations. It calls:

- `reasoner.reason(...)` — for path decisions during store/retrieve
- `embedder.embed(...)` — for generating vectors on node content
- `extractor.extract(...)` — for context extraction from binary files
- `generator.generate(...)` — for summarization of content and node summaries

Memory never thinks about models, providers, or endpoints.

---

## Why NeuroLink

Instead of building provider implementations in Rust:

| Without NeuroLink | With NeuroLink |
|---|---|
| Build and maintain Anthropic API client in Rust | NeuroLink handles it |
| Build and maintain OpenAI API client in Rust | NeuroLink handles it |
| Build and maintain Ollama, Google, AWS clients | NeuroLink handles it |
| Implement failover, retry, provider-specific quirks | NeuroLink handles it |
| Handle 13+ different API formats | One HTTP call to NeuroLink |
| Maintain streaming for each provider | NeuroLink handles it |
| Handle multimodal input per provider | NeuroLink handles it |

NeuroLink is production-tested at Juspay's scale. We get 13 providers, 50+ file type handlers, failover chains, and streaming — for free. Our Rust crate stays thin and focused on what matters: typed interfaces and structured output enforcement.
