# Memory Module — Redesign

> Standalone knowledge graph service (server + SDK) that stores and retrieves contextual information using LLM-guided path navigation.

## Overview

Memory is not an internal Rust trait embedded in the orchestrator. It is a **standalone module** — a server + SDK — that any consumer can use via REST, gRPC, or direct Rust crate calls. All three hit the same core logic.

Memory deals with two things:

1. **Store** — take user input, use LLM reasoning to determine where in the graph it belongs, create/extend the path, store content at the target node
2. **Retrieve** — take a query, use LLM reasoning to navigate the graph, find and return relevant information

The graph is not a rigid schema. It is a contextual, dynamic structure that grows organically based on what the user stores. It is not limited to code or projects — it can hold anything: finances, plans, preferences, decisions, documents.

---

## Module Boundary

```
memory-sdk (crate)
├── store(input: StoreRequest) → StoreResult
├── retrieve(query: RetrieveRequest) → RetrieveResult
└── (internal: background verify + reorganise)

memory-server
├── REST  → calls memory-sdk
└── gRPC  → calls memory-sdk
```

The SDK is the real logic. The server is just transport.

---

## Dependencies (all injected, trait-based)

```
Memory SDK
├── PostgreSQL          (node tree, metadata, embeddings)
├── Content Store       (filesystem, content-addressed)
├── LLM Reasoner        (structured path decisions for store/retrieve)
└── Content Extractor   (context extraction from files — images, PDFs, etc.)
```

Memory does not own any models or databases. It receives interfaces and orchestrates them.

---

## Design Principles

1. **Functionally independent** — Memory does not know about tasks, schedulers, agents, or devices. It is a standalone knowledge graph service.
2. **Fixed interfaces** — All communication through well-defined interfaces that can be exposed externally.
3. **LLM-navigated** — Path creation and traversal are driven by LLM reasoning, not hardcoded if/else logic.
4. **Single user design** — One user, one graph. Multi-user is handled later by having a "global" user graph that gets merged at retrieval time.
5. **Hybrid storage** — PostgreSQL for structure + small content + embeddings. Filesystem for large/binary content.

---

## Graph Structure

The graph is a tree of nodes addressed by paths. Paths are the identity.

### Example Graph

```
projects/
  ecom-backend/ — "E-commerce backend, Rust, JWT auth, PostgreSQL"
    architecture/ — "System design decisions"
      auth/ — "JWT-based authentication approach"
        tokens/ — "Token rotation and refresh strategy"
        middleware/ — "Auth middleware implementation"
    bugs/ — "Known issues and investigations"
    deployments/ — "CI/CD and infrastructure"
  marketing-site/ — "Next.js marketing site"
    content/ — "Copy and campaigns"
global/
  typescript/ — "TypeScript coding preferences and patterns"
  finances/ — "Personal finance tracking"
    q1-projections/ — "Q1 2026 financial projections"
planning/
  vacation/ — "2026 trip planning"
```

Paths are not predefined. They emerge from content through LLM reasoning.

### Node Structure

Every node at every level carries context — not just leaves. Intermediate nodes hold a brief description of what's beneath them. This is what lets the LLM navigate without scanning every leaf.

```
Node
├── path            "projects/ecom/architecture/auth"     (ltree, primary key)
├── summary         "JWT-based auth decisions for ecom"   (always present)
├── content_type    "decision" | "document" | "preference" | ...
├── tags            ["jwt", "auth", "rs256"]
├── metadata        { arbitrary jsonb }
├── content         (optional — inline text, ≤ 100KB)
├── content_refs    (optional — references to filesystem content)
│   └── [{hash, filename, media_type, size_bytes, context}]
├── embedding       (optional — vector of content or summary)
├── created_at
└── updated_at
```

**Content rules:**
- Text content ≤ 100KB → inline in `content` column
- Text content > 100KB → filesystem, referenced in `content_refs`
- Binary content (images, videos, PDFs, audio) → always filesystem, regardless of size
- Every file gets context extraction before storage — a textual description of the file's contents stored in `content_refs[].context` so the LLM can reason about it without opening the file

---

## Storage Architecture

### Hybrid: PostgreSQL + Filesystem

```
┌──────────────────────────────────────────────┐
│              Graph Engine                     │
├──────────────────────┬───────────────────────┤
│     PostgreSQL       │     Filesystem        │
│                      │                       │
│  node metadata       │  large content        │
│  summaries           │  (text > 100KB)       │
│  small content       │  all binary files     │
│  embeddings          │  (images, video,      │
│  path hierarchy      │   PDFs, audio)        │
│  tags, metadata      │                       │
└──────────────────────┴───────────────────────┘
```

### PostgreSQL Schema

```sql
CREATE EXTENSION IF NOT EXISTS ltree;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE nodes (
    path ltree PRIMARY KEY,
    summary text NOT NULL,
    content_type text,
    tags text[],
    metadata jsonb DEFAULT '{}',

    -- inline content (text ≤ 100KB)
    content text,

    -- filesystem references (large text or binary)
    content_refs jsonb DEFAULT '[]',
    -- e.g., [
    --   {
    --     "hash": "ab3f8c...a1",
    --     "filename": "design-doc.md",
    --     "media_type": "text/markdown",
    --     "size_bytes": 204800,
    --     "context": "Detailed design document covering JWT auth flow..."
    --   },
    --   {
    --     "hash": "d7e219...f4",
    --     "filename": "auth-flow.png",
    --     "media_type": "image/png",
    --     "size_bytes": 48000,
    --     "context": "Architecture diagram showing JWT auth flow: client → API gateway → token validation..."
    --   }
    -- ]

    embedding vector(768),

    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- path hierarchy queries (ltree GiST index)
CREATE INDEX idx_nodes_path_gist ON nodes USING gist (path);

-- vector similarity search (HNSW)
CREATE INDEX idx_nodes_embedding ON nodes USING hnsw (embedding vector_cosine_ops);

-- fast tag filtering
CREATE INDEX idx_nodes_tags ON nodes USING gin (tags);
```

### Why ltree

`ltree` gives native hierarchical path queries without storing children explicitly:

```sql
-- immediate children of 'projects.ecom'
SELECT * FROM nodes WHERE path ~ 'projects.ecom.*{1}';

-- entire subtree under 'projects.ecom'
SELECT * FROM nodes WHERE path <@ 'projects.ecom';

-- ancestors of a node (root to target)
SELECT * FROM nodes WHERE path @> 'projects.ecom.architecture.auth'
ORDER BY nlevel(path);

-- vector search scoped to a subtree
SELECT path, summary, embedding <=> $query_vec AS distance
FROM nodes
WHERE path <@ 'projects.ecom'
  AND embedding IS NOT NULL
ORDER BY distance
LIMIT 10;
```

### Filesystem Content Store

Content-addressed storage. Files stored by their hash. No duplicates, no path coupling.

```
/data/content/
├── ab/
│   └── ab3f8c...a1.md          (large text document)
├── d7/
│   └── d7e219...f4.png         (image)
└── f2/
    └── f291bb...c8.mp4         (video)
```

Two-character prefix directories to avoid flat directory with millions of files.

---

## Storage Interfaces (trait-based, pluggable)

### Node Store

```rust
trait NodeStore: Send + Sync {
    async fn get(&self, path: &str) -> Result<Option<Node>>;
    async fn put(&self, path: &str, node: &Node) -> Result<()>;
    async fn delete(&self, path: &str) -> Result<()>;
    async fn children(&self, path: &str) -> Result<Vec<Node>>;
    async fn subtree(&self, path: &str) -> Result<Vec<Node>>;
    async fn exists(&self, path: &str) -> Result<bool>;
}
```

### Vector Index

```rust
trait VectorIndex: Send + Sync {
    async fn insert(&self, path: &str, embedding: &[f32]) -> Result<()>;
    async fn search(
        &self,
        query: &[f32],
        prefix: Option<&str>,  // scope search to a subtree
        top_k: usize,
    ) -> Result<Vec<ScoredPath>>;
    async fn delete(&self, path: &str) -> Result<()>;
}
```

### Content Store

```rust
trait ContentStore: Send + Sync {
    /// Store content, returns its hash reference
    async fn put(&self, data: &[u8], filename: &str, media_type: &str) -> Result<ContentRef>;

    /// Retrieve content by hash
    async fn get(&self, hash: &str) -> Result<Vec<u8>>;

    /// Check existence without reading
    async fn exists(&self, hash: &str) -> Result<bool>;

    /// Delete content by hash
    async fn delete(&self, hash: &str) -> Result<()>;
}

struct ContentRef {
    hash: String,
    filename: String,
    media_type: String,
    size_bytes: u64,
}
```

Note: With PostgreSQL + ltree, `NodeStore` and `VectorIndex` will likely be implemented as one struct backed by the same database. The traits are still separate for clarity and testability.

---

## LLM Dependencies (injected)

### LLM Reasoner

Used for path decisions during store and retrieve operations.

```rust
trait LlmReasoner: Send + Sync {
    async fn reason(&self, prompt: &str, context: &str) -> Result<String>;
}
```

Returns structured JSON responses — not free text. Examples below.

**Store operation — LLM returns:**

```json
{
  "action": "store",
  "path": "projects/ecom/architecture/auth",
  "create_nodes": ["architecture", "auth"],
  "node_summary": "Authentication approach for ecom-backend",
  "content_type": "decision",
  "tags": ["jwt", "auth", "backend"]
}
```

**Retrieve operation — LLM returns:**

```json
{
  "traversal": [
    {"path": "projects/ecom/architecture", "reason": "auth decisions live under architecture"},
    {"path": "global/typescript", "reason": "coding style preferences may be relevant"}
  ],
  "search_terms": ["jwt", "authentication"]
}
```

### Content Extractor

Used to generate textual context from binary files before storage.

```rust
trait ContentExtractor: Send + Sync {
    async fn extract(&self, data: &[u8], media_type: &str) -> Result<ExtractionResult>;
}

struct ExtractionResult {
    context: String,      // detailed description of the file contents
    summary: String,      // one-line summary
}
```

Backed by:
- Vision model for images
- PDF parser + LLM for documents
- Transcription model + LLM for audio/video
- Text extraction for code files, markdown, etc.

---

## Core Operations

### Store

```
store(input, user_context) → ack

1. If input contains files (images, PDFs, etc.):
   a. Extract context from each file via ContentExtractor
   b. Store files in ContentStore (filesystem)
   c. Keep content references + extracted context

2. LLM Reasoner receives:
   - The user input / content to store
   - A graph map (top-level node summaries)
   - Returns structured path decision

3. Graph Engine:
   a. Walk the path top-down, create missing nodes
   b. Write content at target node (inline or filesystem based on rules)
   c. Update ancestor node summaries to reflect new child
   d. Generate and store embedding for the content

4. Queue background verification job
```

### Retrieve

```
retrieve(query, user_context) → results

1. LLM Reasoner receives:
   - The query
   - A graph map (top-level node summaries)
   - Returns traversal plan (which branches to explore)

2. Graph Engine:
   a. Read node summaries at each level of the traversal plan
   b. Feed summaries back to LLM for refinement
      ("go deeper here, skip that branch")
   c. Collect content from target nodes

3. Optional: vector search within identified subtrees
   for things the LLM navigation might have missed

4. Return merged results
```

### Background Verification

```
background_verify(operation_log)

1. Review recent store operations
2. Check path correctness — did the LLM place it well?
3. Check for duplicate branches that should be merged
4. Check for subtrees that are too deep and should be flattened
5. Reorganise if needed
6. Update intermediate node summaries to stay accurate
```

---

## Graph Map

The graph map is what the LLM sees when reasoning about path decisions. It is a compact view of the graph — paths + summaries, a few levels deep.

```
projects/
  ecom/ — "E-commerce backend, Rust, JWT auth, PostgreSQL"
    architecture/ — "System design decisions"
    bugs/ — "Known issues and investigations"
    deployments/ — "CI/CD and infrastructure"
  marketing-site/ — "Next.js marketing site"
    content/ — "Copy and campaigns"
global/
  typescript/ — "TypeScript coding preferences and patterns"
  finances/ — "Personal finance tracking"
planning/
  vacation/ — "2026 trip planning"
```

Generated via:

```sql
-- top N levels of the graph
SELECT path, summary, content_type, nlevel(path) AS depth
FROM nodes
WHERE nlevel(path) <= 2
ORDER BY path;

-- deeper view of a specific branch
SELECT path, summary, content_type
FROM nodes
WHERE path <@ 'projects.ecom'
  AND nlevel(path) - nlevel('projects.ecom') <= 3
ORDER BY path;
```

Small enough for a prompt. Informative enough for the LLM to make good path decisions.

---

## Content Decision Logic

```
fn store_content(node_path, content, filename, media_type):

    if is_binary(media_type):                        # images, video, pdf, audio
        → content_extractor.extract(data, media_type)
        → content_store.put(data)
        → add to node.content_refs (with extracted context)
        → set node.content = extracted context summary
        → generate embedding from extracted context

    elif content.len() > 100KB:                      # large text
        → content_store.put(data)
        → add to node.content_refs
        → set node.content = LLM-generated summary
        → generate embedding from summary

    else:                                            # small text (≤ 100KB)
        → set node.content = text
        → generate embedding from text
```

---

## What Changed From v1

| Aspect | v1 (02-memory.md) | v2 (this doc) |
|--------|-------------------|---------------|
| Nature | Internal Rust trait (`MemoryStore`) | Standalone server + SDK |
| Interface | `Arc<dyn MemoryStore>` | REST, gRPC, Rust crate |
| Graph structure | Rigid schema (user → project → task → decision) | Dynamic, LLM-navigated paths |
| Path creation | Hardcoded relations (RELATE) | LLM reasons about where to store |
| Retrieval | Predefined query patterns | LLM reasons about how to traverse |
| Storage | SurrealDB only | PostgreSQL (ltree + pgvector) + filesystem |
| Content handling | All in database | Hybrid: inline ≤ 100KB, filesystem for large/binary |
| Binary files | Not addressed | Content-addressed filesystem with context extraction |
| Multi-tenancy | Baked in (WHERE owner = $user) | Single user design; global user merged at retrieval later |
| Dependencies | Owns SurrealDB connection | All dependencies injected via traits |
| Scope | Tied to orchestrator | Functionally independent, usable by anything |
