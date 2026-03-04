# NeuroLink + LiteLLM Benchmark Report

**Date:** 2026-03-04
**Endpoint:** LiteLLM (via NeuroLink SDK, configured via LITELLM_BASE_URL)
**NeuroLink version:** v9.x
**Models tested:** kimi-latest, glm-latest, glm-flash-experimental, open-fast, open-large

## Executive Summary

NeuroLink adds minimal overhead for basic generation and provides valuable features like Zod schema validation for structured output. Notably, `glm-flash-experimental` which fails completely on direct API calls **works through NeuroLink** with schema enforcement.

**Best model via NeuroLink:** `open-fast` (MiniMax-M2.5) — best balance of structured JSON quality, latency, streaming, and summarization.

---

## Results by Task

### 1. Structured JSON Output (Memory Path Reasoning)

| Model | Status | Latency | Schema Valid | Path Quality |
|-------|--------|---------|-------------|--------------|
| **glm-flash-experimental** | **PASS** | **5,945ms** | **true** | Good — 6-level path |
| open-fast | PASS | 7,599ms | true | Good — 6-level path |
| open-large | PASS | 10,121ms | true | Good — 4-level path |
| kimi-latest | PARTIAL | 12,820ms | false | Hit token limit |
| glm-latest | PASS | 14,697ms | true | Good — 5-level path |

### 2. Traversal Reasoning

| Model | Status | Latency | Strategy | Paths Found |
|-------|--------|---------|----------|-------------|
| glm-flash-experimental | PASS | 6,477ms | targeted | 3 |
| open-fast | PASS | 6,595ms | breadth_first | 4 |
| open-large | PASS | 6,935ms | breadth_first | 5 |
| kimi-latest | PASS | 8,148ms | targeted | 6 |
| glm-latest | PASS | 10,562ms | targeted | 6 |

All models scored quality 1.0 — correctly identified both editor preferences and programming skills paths.

### 3. Summarization

| Model | Status | Latency | Response Length | Quality |
|-------|--------|---------|----------------|---------|
| **glm-flash-experimental** | **FAIL** | 4,181ms | 0 chars (empty) | 0 |
| kimi-latest | PASS | 6,459ms | 568 chars | 1.0 |
| open-fast | PASS | 6,399ms | 812 chars | 1.0 |
| open-large | PASS | 6,584ms | 2,405 chars | 1.0 (verbose) |
| glm-latest | PASS | 7,585ms | 818 chars | 1.0 |

### 4. Raw Latency (Minimal Prompt, 3 runs)

| Model | Avg | Min | Max |
|-------|-----|-----|-----|
| **glm-flash-experimental** | **331ms** | 276ms | 420ms |
| open-large | 427ms | 377ms | 507ms |
| open-fast | 478ms | 448ms | 511ms |
| glm-latest | 641ms | 582ms | 694ms |
| kimi-latest | 656ms | 431ms | 1,052ms |

### 5. Streaming

| Model | Total | Time-to-First-Chunk | Chunks |
|-------|-------|---------------------|--------|
| open-fast | 3,046ms | 1,270ms | 130 |
| open-large | 3,280ms | 1,855ms | 118 |
| kimi-latest | 3,392ms | 1,802ms | 132 |
| glm-latest | 3,457ms | 992ms | 74 |
| glm-flash-experimental | 4,353ms | 3,974ms | 26 |

### 6. NeuroLink-Specific Features

| Feature | Result |
|---------|--------|
| Conversation History | API calls succeed but models don't reference injected history |
| System Prompt | Only open-large partially followed it; others ignored |
| Zod Schema Validation | Works well — 4/5 models produce valid schema output |
| Streaming | Clean async iterator API across all models |

---

## Token Usage

| Model | Task | Input Tokens | Output Tokens | Total |
|-------|------|-------------|---------------|-------|
| kimi-latest | structured_json | 802 | 1,024 | 1,826 |
| kimi-latest | traversal | 949 | 648 | 1,597 |
| kimi-latest | summarization | 758 | 512 | 1,270 |
| glm-latest | structured_json | 733 | 681 | 1,414 |
| glm-latest | traversal | 872 | 487 | 1,359 |
| glm-latest | summarization | 693 | 358 | 1,051 |
| glm-flash-experimental | structured_json | 354 | 734 | 1,088 |
| glm-flash-experimental | traversal | 493 | 831 | 1,324 |
| open-fast | structured_json | 193 | 513 | 706 |
| open-fast | traversal | 329 | 459 | 788 |
| open-fast | summarization | 347 | 450 | 797 |
| open-large | structured_json | 632 | 820 | 1,452 |
| open-large | traversal | 769 | 549 | 1,318 |
| open-large | summarization | 758 | 512 | 1,270 |

`open-fast` is the most token-efficient across all task types.

---

## Known Issues

1. **Conversation history:** `conversationHistory` parameter doesn't inject context properly through LiteLLM provider
2. **System prompt:** Unreliable pass-through for most models via LiteLLM
3. **Double path:** Models list endpoint has `/v1/v1/` path issue (non-blocking)
4. **Memory leak:** EventEmitter warning when creating many NeuroLink instances — use singleton pattern
