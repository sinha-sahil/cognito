# Benchmark Comparison: Direct LiteLLM API vs NeuroLink

**Date:** 2026-03-04
**Endpoint:** LiteLLM (configured via LITELLM_ENDPOINT)

## Overview

Two benchmark runs compared calling the LiteLLM endpoint directly (Python, OpenAI SDK) vs through NeuroLink (Node.js, NeuroLink SDK). Same models, similar prompts, same endpoint.

---

## 1. Structured JSON Output (Path Decision)

The most critical test for our Memory module — can the model return valid, schema-conforming JSON for graph path decisions?

### Success Rate (JSON valid + schema valid)

| Model | Direct API | Via NeuroLink | Notes |
|-------|-----------|---------------|-------|
| **open-fast** | **3/3 (100%)** | **PASS** | Consistent winner on both |
| **glm-latest** | **3/3 (100%)** | **PASS** | Reliable on both |
| glm-flash-experimental | **0/3 (0%)** | **PASS** | Fails direct, works via NeuroLink (Zod schema helps) |
| kimi-latest | 1/3 (33%) | PARTIAL | Leaks chain-of-thought on both |
| open-large | not tested direct | PASS | Only tested via NeuroLink |

**Key finding:** NeuroLink's Zod schema validation rescues `glm-flash-experimental` — the model that returns null/empty on direct calls produces valid structured output when NeuroLink enforces the schema.

### Latency Comparison (Structured JSON)

| Model | Direct API | Via NeuroLink | Overhead |
|-------|-----------|---------------|----------|
| open-fast | 5.53s avg (3 runs) | 7.60s | +2.07s (+37%) |
| glm-latest | 9.69s avg (3 runs) | 14.70s | +5.01s (+52%) |
| glm-flash-experimental | N/A (fails) | 5.95s | N/A |
| kimi-latest | 11.99s avg | 12.82s | +0.83s (+7%) |

NeuroLink adds variable overhead — from +7% to +52% depending on model. Some of this is SDK initialization and Zod validation, some may be prompt wrapping.

---

## 2. Traversal Reasoning

### Success Rate

| Model | Direct API | Via NeuroLink |
|-------|-----------|---------------|
| **open-fast** | **3/3 (100%)** | **PASS** |
| **glm-latest** | **3/3 (100%)** | **PASS** |
| glm-flash-experimental | 0/3 (0%) | PASS |
| kimi-latest | 0/3 (0%) | PASS |
| open-large | not tested | PASS |

**Key finding:** Both `kimi-latest` and `glm-flash-experimental` fail on direct traversal calls but **pass through NeuroLink**. NeuroLink's prompt engineering or schema enforcement is significantly improving reliability for weaker models.

### Latency Comparison (Traversal)

| Model | Direct API | Via NeuroLink | Overhead |
|-------|-----------|---------------|----------|
| open-fast | 8.06s avg | 6.60s | **-1.46s (-18%)** |
| glm-latest | 12.90s avg | 10.56s | **-2.34s (-18%)** |
| kimi-latest | 14.32s avg | 8.15s | **-6.17s (-43%)** |

Interesting — NeuroLink is **faster** on traversal tasks. Likely because the prompts differ slightly (NeuroLink may use more efficient prompt structure).

---

## 3. Summarization

### Success Rate

| Model | Direct API | Via NeuroLink |
|-------|-----------|---------------|
| open-fast | 3/3 | PASS (quality 1.0) |
| glm-latest | 3/3 | PASS (quality 1.0) |
| glm-flash-experimental | 2/3 | FAIL (empty) |
| kimi-latest | 3/3 | PASS (quality 1.0) |

`glm-flash-experimental` remains unreliable for free-text generation on both paths.

### Latency Comparison (Summarization)

| Model | Direct API | Via NeuroLink | Overhead |
|-------|-----------|---------------|----------|
| open-fast | 5.09s avg | 6.40s | +1.31s (+26%) |
| glm-latest | 3.54s avg | 7.59s | +4.05s (+114%) |
| kimi-latest | 7.28s avg | 6.46s | **-0.82s (-11%)** |

---

## 4. Raw Latency (Minimal Prompt)

| Model | Direct API | Via NeuroLink | Notes |
|-------|-----------|---------------|-------|
| glm-flash-experimental | not tested | 331ms | Fastest raw |
| open-large | not tested | 427ms | |
| open-fast | not tested | 478ms | |
| glm-latest | not tested | 641ms | |
| kimi-latest | not tested | 656ms | High variance (431-1052ms) |

Raw latency was only tested via NeuroLink. These represent baseline model response times for minimal prompts.

---

## 5. Embeddings

Only tested via direct API (NeuroLink embedding path not benchmarked separately).

| Metric | Value |
|--------|-------|
| Model | gemini-embedding-001 |
| Dimensions | 3072 |
| Single embed latency | 2.66s |
| Batch (5) latency | 1.61s |
| Same-topic similarity | 0.88 |
| Related queries similarity | 0.70 |
| Unrelated similarity | 0.52 |

Good semantic discrimination for memory graph use cases.

---

## 6. Token Efficiency

| Model | Task | Direct (total tokens) | NeuroLink (total tokens) |
|-------|------|-----------------------|--------------------------|
| open-fast | path decision | ~370 avg | 706 |
| open-fast | traversal | ~570 avg | 788 |
| open-fast | summarization | ~370 avg | 797 |
| glm-latest | path decision | ~450 avg | 1,414 |
| glm-latest | traversal | ~630 avg | 1,359 |
| glm-latest | summarization | ~295 avg | 1,051 |

NeuroLink uses more tokens — likely because it wraps prompts with additional system instructions and schema definitions. This is the cost of schema enforcement.

---

## 7. Streaming

Only tested via NeuroLink.

| Model | Total | Time-to-First-Chunk | Chunks | Verdict |
|-------|-------|---------------------|--------|---------|
| **open-fast** | **3,046ms** | **1,270ms** | **130** | **Best overall** |
| open-large | 3,280ms | 1,855ms | 118 | Good |
| kimi-latest | 3,392ms | 1,802ms | 132 | OK |
| glm-latest | 3,457ms | 992ms | 74 | Best TTFC |
| glm-flash-experimental | 4,353ms | 3,974ms | 26 | Poor |

---

## Summary: Direct API vs NeuroLink

| Dimension | Direct API | NeuroLink | Winner |
|-----------|-----------|-----------|--------|
| **JSON reliability** | 2/4 models reliable | 4/5 models reliable | **NeuroLink** — schema enforcement saves weak models |
| **Latency (structured)** | Faster for open-fast, glm-latest | Adds 7-52% overhead | **Direct** — when model is already reliable |
| **Latency (traversal)** | Slower | Faster by 18-43% | **NeuroLink** — better prompt structure |
| **Token usage** | Lower | Higher (schema wrapping) | **Direct** — fewer tokens consumed |
| **Streaming** | Not tested | Works across all models | **NeuroLink** — clean API |
| **Provider abstraction** | Manual | Built-in (13 providers) | **NeuroLink** |
| **Schema validation** | Must build ourselves | Built-in (Zod) | **NeuroLink** |
| **Model coverage** | Reliable only with strong models | Makes weak models usable | **NeuroLink** |

---

## Recommendation for Cognito Memory Module

**Use NeuroLink as the LLM backend.** The benefits outweigh the costs:

1. **Reliability gain** — NeuroLink makes 4/5 hosted models produce valid structured output vs 2/4 on direct calls. For a production system, this reliability matters more than raw speed.

2. **Schema enforcement** — We don't need to build JSON validation in Rust. NeuroLink handles it.

3. **Provider flexibility** — Swap models/providers via config without code changes.

4. **Acceptable overhead** — 7-52% latency increase on structured tasks, but traversal is actually faster. For background operations (store, verify), this overhead is negligible.

### Recommended Model Configuration

| Capability | Model | Reason |
|------------|-------|--------|
| **Reasoner** (path decisions, traversal) | `open-fast` | Best balance: fast, reliable JSON, good quality |
| **Generator** (summarization) | `open-fast` or `glm-latest` | Both good; glm-latest faster for pure summarization on direct calls |
| **Embedder** | `gemini-embedding-001` | 3072 dims, good semantic discrimination, batch support |
| **Extractor** (vision) | Cloud model (TBD) | No hosted model supports vision |
| **Fallback** | `glm-latest` | 100% JSON reliability, solid across all tasks |
