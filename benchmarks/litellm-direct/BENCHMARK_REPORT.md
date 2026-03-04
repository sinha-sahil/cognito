# LLM Benchmark Report for Cognito Memory Module

**Date:** 2026-03-04
**Endpoint:** LiteLLM (configured via LITELLM_ENDPOINT)
**Models tested:** kimi-latest, glm-flash-experimental, glm-latest, open-fast

## Executive Summary

**Recommended models for Memory module:**
1. **`open-fast` (MiniMax-M2.5)** - Best overall: fastest, 100% JSON reliability, good quality
2. **`glm-latest` (GLM-5-Dev)** - Strong second: 100% JSON reliability, good quality, slightly slower
3. **`kimi-latest` (Kimi-K2.5-Dev)** - Not recommended for structured output (leaks reasoning text), decent for summarization
4. **`glm-flash-experimental` (GLM-4.7-Flash)** - Not recommended (returns null content on structured tasks)

**Embedding:** `gemini-embedding-001` works well - 3072 dimensions, good semantic similarity scores.

---

## Detailed Results

### Test 1: Structured JSON Output (Path Decision)

Task: Given user input + graph map, return a JSON path decision with path, create_nodes, node_summary, content_type, tags.

| Model | JSON Valid | Schema Valid | Avg Latency | Notes |
|-------|-----------|-------------|-------------|-------|
| kimi-latest | 1/3 | 1/3 | 11.99s | Leaks reasoning/thinking text before JSON in 2/3 runs |
| glm-flash-experimental | 0/3 | 0/3 | N/A | Returns null content (model returns empty response) |
| **glm-latest** | **3/3** | **3/3** | **9.69s** | Perfect reliability |
| **open-fast** | **3/3** | **3/3** | **5.53s** | Perfect reliability, fastest |

**Quality of JSON outputs (both glm-latest and open-fast):**
- Both correctly routed to `["root", "learning", "books"]`
- Both created a sensible node ID for the book
- Both classified as "event" content type
- Both produced relevant tags (book, distributed-systems, etc.)
- Summaries were concise and accurate

### Test 2: Traversal Reasoning

Task: Given a query + graph map, return a structured traversal plan with nodes to visit/expand/skip, expected paths, query type, confidence.

| Model | JSON Valid | Schema Valid | Avg Latency | Notes |
|-------|-----------|-------------|-------------|-------|
| kimi-latest | 0/3 | 0/3 | 14.32s | Always outputs reasoning text instead of JSON |
| glm-flash-experimental | 0/3 | 0/3 | N/A | Returns null content |
| **glm-latest** | **3/3** | **3/3** | **12.90s** | Perfect reliability |
| **open-fast** | **3/3** | **3/3** | **8.06s** | Perfect reliability, fastest |

**Quality of traversal plans:**
- Both models produced logical traversal sequences (root -> work -> projects, root -> learning)
- Both correctly identified the query spans work AND learning domains
- Confidence values were reasonable (0.7-0.8)
- Query type correctly classified as "search" or "aggregate"

### Test 3: Summarization

Task: Summarize a meeting notes paragraph into 1-2 sentences under 50 words.

| Model | Success Rate | Avg Latency | Quality |
|-------|-------------|-------------|---------|
| kimi-latest | 3/3 | 7.28s | Good - concise, captures key decisions |
| glm-flash-experimental | 2/3 | 6.56s | Good when it works, but 1/3 null responses |
| **glm-latest** | **3/3** | **3.54s** | **Good - concise, accurate, fastest** |
| open-fast | 3/3 | 5.09s | Good - slightly longer but comprehensive |

**Sample outputs:**
- **glm-latest:** "The team planned a Cognito memory module using Neo4j knowledge graph with Redis cache, where LLM handles routing, traversal, and summarization, estimated at 3 sprints."
- **open-fast:** "Team decided to implement Cognito's memory module using a Neo4j knowledge graph with Redis cache, using the LLM for routing and summarization."

### Test 4: Latency Summary

Average latency across all tasks (lower is better):

| Model | Path Decision | Traversal | Summarization | Overall Avg |
|-------|--------------|-----------|---------------|-------------|
| kimi-latest | 11.99s | 14.32s | 7.28s | 11.20s |
| glm-flash-experimental | N/A | N/A | 6.56s | N/A |
| glm-latest | 9.69s | 12.90s | 3.54s | 8.71s |
| **open-fast** | **5.53s** | **8.06s** | **5.09s** | **6.23s** |

### Test 5: Embeddings (gemini-embedding-001)

| Metric | Value |
|--------|-------|
| Dimensions | 3072 |
| Single embedding latency | 2.66s |
| Batch (5 texts) latency | 1.61s |

**Semantic similarity scores (cosine):**
| Pair | Similarity | Assessment |
|------|-----------|------------|
| Node summary vs Long content (same topic) | 0.8815 | Excellent - correctly identifies same-topic content |
| Query "books" vs Query "reading" (similar queries) | 0.6958 | Good - recognizes semantic similarity |
| Query "books" vs Tag "distributed-systems" (related) | 0.7304 | Good - captures topical relationship |
| Node summary vs Tag "distributed-systems" (different) | 0.5344 | Appropriate - lower for less related content |
| Query "books" vs Node summary (cross-type) | 0.5243 | Appropriate - different intents correctly separated |

Embeddings show good discriminative power for memory graph use cases (high similarity for related content, lower for unrelated).

---

## Model Recommendations for Memory Module

### Primary: `open-fast` (MiniMax-M2.5)
- **Use for:** Path routing, traversal planning, structured JSON tasks
- **Why:** Fastest (6.23s avg), 100% JSON/schema validity, good output quality
- **Cost:** Cheapest hosted option

### Secondary: `glm-latest` (GLM-5-Dev)
- **Use for:** Fallback for structured tasks, summarization (fastest at 3.54s)
- **Why:** 100% reliable JSON, slightly better summarization quality
- **Note:** ~40% slower than open-fast on structured tasks

### Summarization: Either `glm-latest` or `open-fast`
- Both produce good summaries; glm-latest is slightly faster for this task

### NOT recommended:
- **kimi-latest:** Leaks chain-of-thought/reasoning text into output, unreliable for structured JSON (1/6 success rate across structured tests). Would need explicit `response_format: json_object` or system prompt tuning to suppress thinking output.
- **glm-flash-experimental:** Returns null/empty content on most tasks. May need different API parameters or may be misconfigured in the LiteLLM proxy.

### Embeddings: `gemini-embedding-001`
- Works well for memory graph use cases
- 3072-dimensional vectors provide good semantic discrimination
- Batch processing supported and faster than individual calls

---

## Raw Data

Full benchmark results saved to `/tmp/synapse-llm-bench/results.json`
Benchmark scripts at `/tmp/synapse-llm-bench/benchmark.py` and `/tmp/synapse-llm-bench/test_embeddings.py`
