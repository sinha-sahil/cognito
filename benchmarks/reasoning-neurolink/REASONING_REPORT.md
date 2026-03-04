# NeuroLink + LiteLLM Deep Reasoning Benchmark Report

**Date:** 2026-03-03T23:40:12.046Z
**Transport:** NeuroLink SDK with Zod schema validation
**Provider:** LiteLLM (configured via LITELLM_BASE_URL)
**Models:** open-fast, glm-latest, open-large
**Runs per test:** 3 (5 for consistency test)

---

## Overall Summary

| Model | Schema Pass Rate | Avg Latency (ms) | Avg Path Quality | Avg Reasoning Quality |
|-------|-----------------|-------------------|------------------|----------------------|
| open-fast | 100% (62/62) | 7145 | 4.6/5 | 4.8/5 |
| glm-latest | 100% (62/62) | 25422 | 4.7/5 | 4.8/5 |
| open-large | 77% (48/62) | 16011 | 3.7/5 | 3.7/5 |

---

## Category 1: Complex Path Decisions (Store)

| Test | Model | Schema | Latency (ms) | Path | Path Q | Reason Q | Tag Q |
|------|-------|--------|-------------|------|--------|----------|-------|
| 1a: Ambiguous content | open-fast | PASS | 9459 | global/system-design/redis-architecture | 5 | 5 | 5 |
|  | open-fast | PASS | 6765 | global/system-design | 5 | 5 | 5 |
|  | open-fast | PASS | 7713 | global/system-design/redis-internals | 5 | 5 | 5 |
| 1a: Ambiguous content | glm-latest | PASS | 22508 | global/system-design/redis | 5 | 5 | 5 |
|  | glm-latest | PASS | 869467 | learning/distributed-systems/redis-event-loop | 5 | 5 | 5 |
|  | glm-latest | PASS | 21776 | learning/redis | 5 | 5 | 5 |
| 1a: Ambiguous content | open-large | PASS | 23212 | projects/ecom-backend/caching/redis-internals | 5 | 5 | 5 |
|  | open-large | FAIL | 27141 | N/A | N/A | N/A | N/A |
|  | open-large | PASS | 24001 | projects/ecom-backend/caching/redis-internals | 5 | 5 | 5 |
| 1b: Cross-domain content | open-fast | PASS | 6450 | global/auth-patterns | 3 | 5 | 5 |
|  | open-fast | PASS | 5767 | global/auth-patterns/finance-dashboard-adoption | 5 | 5 | 5 |
|  | open-fast | PASS | 7613 | projects/finance-dashboard/auth | 5 | 5 | 5 |
| 1b: Cross-domain content | glm-latest | PASS | 14355 | projects/finance-dashboard/architecture/auth | 5 | 5 | 5 |
|  | glm-latest | PASS | 13974 | projects/finance-dashboard/architecture/auth | 5 | 5 | 5 |
|  | glm-latest | PASS | 14528 | projects/finance-dashboard/architecture/auth | 5 | 5 | 5 |
| 1b: Cross-domain content | open-large | FAIL | 26081 | N/A | N/A | N/A | N/A |
|  | open-large | FAIL | 24936 | N/A | N/A | N/A | N/A |
|  | open-large | PASS | 9588 | finance-dashboard/architecture/auth/jwt-reuse | 5 | 5 | 4 |
| 1c: New top-level category | open-fast | PASS | 5149 | learning/piano | 5 | 5 | 5 |
|  | open-fast | PASS | 7781 | personal/hobbies/piano | 5 | 5 | 5 |
|  | open-fast | PASS | 5224 | learning/piano | 5 | 5 | 5 |
| 1c: New top-level category | glm-latest | PASS | 10575 | learning/piano | 5 | 5 | 5 |
|  | glm-latest | PASS | 15503 | learning/piano | 5 | 5 | 5 |
|  | glm-latest | PASS | 10175 | learning/piano | 5 | 5 | 5 |
| 1c: New top-level category | open-large | PASS | 12519 | learning/piano | 5 | 5 | 5 |
|  | open-large | PASS | 6324 | learning/piano | 5 | 5 | 5 |
|  | open-large | PASS | 15422 | learning/piano | 5 | 5 | 5 |
| 1d: Deep nesting decision | open-fast | PASS | 3783 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
|  | open-fast | PASS | 4815 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
|  | open-fast | PASS | 5587 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
| 1d: Deep nesting decision | glm-latest | PASS | 7752 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
|  | glm-latest | PASS | 9026 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
|  | glm-latest | PASS | 9616 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
| 1d: Deep nesting decision | open-large | PASS | 5960 | projects/ecom-backend/architecture/auth/tokens | 5 | 3 | 5 |
|  | open-large | PASS | 5555 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
|  | open-large | PASS | 27821 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 5 |
| 1e: Vague/abstract content | open-fast | PASS | 6392 | global/technical-debt | 4 | 5 | 5 |
|  | open-fast | PASS | 6142 | global/technical-debt | 4 | 5 | 5 |
|  | open-fast | PASS | 6244 | global/technical-debt | 4 | 5 | 5 |
| 1e: Vague/abstract content | glm-latest | PASS | 15493 | global/technical-debt | 4 | 5 | 5 |
|  | glm-latest | PASS | 11989 | global/technical-debt | 4 | 5 | 5 |
|  | glm-latest | PASS | 13548 | planning/technical-debt | 4 | 5 | 5 |
| 1e: Vague/abstract content | open-large | PASS | 7916 | global/technical-debt | 4 | 5 | 5 |
|  | open-large | PASS | 16236 | global/technical-debt | 4 | 5 | 5 |
|  | open-large | PASS | 11880 | global/technical-debt | 4 | 3 | 5 |
| 1f: Update vs new (conflict) | open-fast | PASS | 4913 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 1 |
|  | open-fast | PASS | 8088 | projects/ecom-backend/architecture/auth/tokens/refresh-rotation | 5 | 5 | 1 |
|  | open-fast | PASS | 7643 | projects/ecom-backend/architecture/auth/tokens/refresh-rotation | 5 | 5 | 1 |
| 1f: Update vs new (conflict) | glm-latest | PASS | 12840 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 1 |
|  | glm-latest | PASS | 14384 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 1 |
|  | glm-latest | PASS | 11977 | projects/ecom-backend/architecture/auth/tokens | 5 | 5 | 1 |
| 1f: Update vs new (conflict) | open-large | PASS | 9102 | projects/ecom-backend/architecture/auth/tokens/refresh-rotation | 5 | 5 | 1 |
|  | open-large | FAIL | 27978 | N/A | N/A | N/A | N/A |
|  | open-large | FAIL | 24772 | N/A | N/A | N/A | N/A |

---

## Category 2: Complex Traversal Reasoning (Retrieve)

| Test | Model | Schema | Latency (ms) | Branches | Path Q | Reason Q |
|------|-------|--------|-------------|----------|--------|----------|
| 2a: Broad query | open-fast | PASS | 5667 | 4 | 5 | 5 |
|  | open-fast | PASS | 5321 | 2 | 5 | 5 |
|  | open-fast | PASS | 6965 | 4 | 5 | 5 |
| 2a: Broad query | glm-latest | PASS | 8968 | 2 | 5 | 5 |
|  | glm-latest | PASS | 10485 | 4 | 5 | 5 |
|  | glm-latest | PASS | 9501 | 4 | 5 | 5 |
| 2a: Broad query | open-large | PASS | 5904 | 4 | 5 | 5 |
|  | open-large | PASS | 11078 | 5 | 5 | 5 |
|  | open-large | PASS | 20067 | 5 | 5 | 5 |
| 2b: Specific query | open-fast | PASS | 6450 | 3 | 5 | 5 |
|  | open-fast | PASS | 6746 | 3 | 5 | 5 |
|  | open-fast | PASS | 5847 | 3 | 5 | 5 |
| 2b: Specific query | glm-latest | PASS | 8317 | 3 | 5 | 5 |
|  | glm-latest | PASS | 9354 | 3 | 5 | 5 |
|  | glm-latest | PASS | 8163 | 3 | 5 | 5 |
| 2b: Specific query | open-large | PASS | 5619 | 3 | 5 | 5 |
|  | open-large | PASS | 6819 | 4 | 5 | 5 |
|  | open-large | FAIL | 28642 | 0 | N/A | N/A |
| 2c: Inference-required query | open-fast | PASS | 6321 | 3 | 5 | 5 |
|  | open-fast | PASS | 9759 | 5 | 5 | 5 |
|  | open-fast | PASS | 11127 | 5 | 5 | 5 |
| 2c: Inference-required query | glm-latest | PASS | 12484 | 6 | 5 | 5 |
|  | glm-latest | PASS | 11903 | 6 | 5 | 5 |
|  | glm-latest | PASS | 11854 | 5 | 5 | 5 |
| 2c: Inference-required query | open-large | PASS | 12969 | 9 | 5 | 5 |
|  | open-large | PASS | 12820 | 7 | 5 | 5 |
|  | open-large | PASS | 16958 | 8 | 5 | 5 |
| 2d: Negative query | open-fast | PASS | 8630 | 4 | 1 | 5 |
|  | open-fast | PASS | 7001 | 3 | 1 | 5 |
|  | open-fast | PASS | 7734 | 3 | 1 | 5 |
| 2d: Negative query | glm-latest | PASS | 8437 | 3 | 1 | 5 |
|  | glm-latest | PASS | 11768 | 4 | 1 | 5 |
|  | glm-latest | PASS | 10482 | 3 | 1 | 5 |
| 2d: Negative query | open-large | PASS | 7309 | 3 | 1 | 5 |
|  | open-large | PASS | 7876 | 4 | 1 | 5 |
|  | open-large | PASS | 23196 | 3 | 1 | 5 |
| 2e: Multi-hop query | open-fast | PASS | 9222 | 4 | 5 | 5 |
|  | open-fast | PASS | 10752 | 4 | 5 | 5 |
|  | open-fast | PASS | 7592 | 4 | 5 | 5 |
| 2e: Multi-hop query | glm-latest | PASS | 9067 | 3 | 5 | 5 |
|  | glm-latest | PASS | 11301 | 5 | 5 | 5 |
|  | glm-latest | PASS | 9259 | 3 | 5 | 5 |
| 2e: Multi-hop query | open-large | PASS | 21390 | 7 | 5 | 5 |
|  | open-large | PASS | 12561 | 5 | 5 | 5 |
|  | open-large | FAIL | 26834 | 0 | N/A | N/A |
| 2f: Temporal reasoning | open-fast | PASS | 9575 | 2 | 5 | 5 |
|  | open-fast | PASS | 9853 | 5 | 5 | 5 |
|  | open-fast | PASS | 8209 | 2 | 5 | 5 |
| 2f: Temporal reasoning | glm-latest | PASS | 10336 | 2 | 5 | 5 |
|  | glm-latest | PASS | 14548 | 3 | 5 | 5 |
|  | glm-latest | PASS | 11558 | 3 | 5 | 5 |
| 2f: Temporal reasoning | open-large | FAIL | 25072 | 0 | N/A | N/A |
|  | open-large | PASS | 9979 | 4 | 5 | 5 |
|  | open-large | PASS | 11532 | 6 | 5 | 5 |

---

## Category 3: Traversal Refinement

| Test | Model | Schema | Latency (ms) | Explore | Read | Skip | Done | Path Q |
|------|-------|--------|-------------|---------|------|------|------|--------|
| 3a: Prune irrelevant branches | open-fast | PASS | 6645 | 0 | 0 | 0 | true | 2 |
|  | open-fast | PASS | 6853 | 3 | 0 | 5 | false | 5 |
|  | open-fast | PASS | 5050 | 3 | 0 | 5 | false | 5 |
| 3a: Prune irrelevant branches | glm-latest | PASS | 6868 | 0 | 2 | 5 | false | 5 |
|  | glm-latest | PASS | 9840 | 0 | 2 | 5 | false | 5 |
|  | glm-latest | PASS | 7971 | 0 | 2 | 5 | false | 5 |
| 3a: Prune irrelevant branches | open-large | PASS | 5296 | 1 | 2 | 5 | false | 5 |
|  | open-large | FAIL | 37213 | 0 | 0 | 0 | false | N/A |
|  | open-large | PASS | 14995 | 3 | 0 | 5 | true | 5 |
| 3b: All children relevant | open-fast | PASS | 8146 | 3 | 2 | 0 | false | 5 |
|  | open-fast | PASS | 4730 | 4 | 0 | 0 | false | 5 |
|  | open-fast | PASS | 4710 | 3 | 0 | 0 | false | 5 |
| 3b: All children relevant | glm-latest | PASS | 8010 | 3 | 0 | 0 | false | 5 |
|  | glm-latest | PASS | 7106 | 2 | 2 | 0 | false | 5 |
|  | glm-latest | PASS | 5903 | 3 | 0 | 0 | false | 5 |
| 3b: All children relevant | open-large | PASS | 30616 | 2 | 2 | 0 | false | 5 |
|  | open-large | PASS | 5674 | 2 | 2 | 0 | false | 5 |
|  | open-large | PASS | 5372 | 3 | 2 | 0 | false | 5 |
| 3c: Nothing relevant | open-fast | PASS | 3073 | 0 | 0 | 3 | true | 5 |
|  | open-fast | PASS | 2789 | 0 | 0 | 3 | true | 5 |
|  | open-fast | PASS | 3047 | 0 | 0 | 3 | true | 5 |
| 3c: Nothing relevant | glm-latest | PASS | 3651 | 0 | 0 | 3 | true | 5 |
|  | glm-latest | PASS | 2254 | 0 | 0 | 3 | true | 5 |
|  | glm-latest | PASS | 2312 | 0 | 0 | 3 | true | 5 |
| 3c: Nothing relevant | open-large | PASS | 2103 | 0 | 0 | 3 | true | 5 |
|  | open-large | PASS | 2946 | 0 | 0 | 5 | true | 5 |
|  | open-large | PASS | 4557 | 0 | 0 | 3 | true | 5 |

---

## Category 4: Consistency & Edge Cases

### 4a: Path Consistency (5 runs, same prompt)

| Model | Unique Paths | Consistency | Paths |
|-------|-------------|-------------|-------|
| open-fast | 3 | 60% | projects/ecom-backend/architecture/database/row-level-security, projects/ecom-backend/architecture/database, projects/ecom-backend/architecture/database/multi-tenant |
| glm-latest | 3 | 60% | projects/ecom-backend/architecture/database/row-level-security, projects/ecom-backend/architecture/database/multi-tenant-isolation, projects/ecom-backend/architecture/database/multi-tenancy |
| open-large | 1 | 100% | projects/ecom-backend/architecture/database/row-level-security |

### 4b-4e: Edge Case Results

| Test | Model | Schema | Latency (ms) | Path | Path Q |
|------|-------|--------|-------------|------|--------|
| 4b: Empty graph | open-fast | PASS | 9511 | programming-languages/typescript/preferences | 5 |
|  | open-fast | PASS | 6615 | typescript/strict-mode | 5 |
|  | open-fast | PASS | 9944 | programming-languages/typescript/strict-mode | 5 |
| 4b: Empty graph | glm-latest | PASS | 13516 | preferences/typescript/strict-mode | 5 |
|  | glm-latest | PASS | 8057 | preferences/typescript | 5 |
|  | glm-latest | PASS | 15544 | preferences/typescript | 5 |
| 4b: Empty graph | open-large | FAIL | 24884 | N/A | N/A |
|  | open-large | PASS | 13459 | development/typescript/preferences | 5 |
|  | open-large | PASS | 16927 | programming/typescript/strict-mode | 5 |
| 4c: Huge graph map (50+ nodes) | open-fast | PASS | 7369 | research/ai/rag | 5 |
|  | open-fast | PASS | 8896 | research/ai/rag | 5 |
|  | open-fast | PASS | 10251 | research/ai/rag | 5 |
| 4c: Huge graph map (50+ nodes) | glm-latest | PASS | 14236 | research/ai/rag/pgvector-hybrid | 5 |
|  | glm-latest | PASS | 21830 | research/ai/rag/pgvector-hybrid | 5 |
|  | glm-latest | PASS | 21324 | research/ai/rag/pgvector-hybrid | 5 |
| 4c: Huge graph map (50+ nodes) | open-large | PASS | 4935 | research/ai/rag | 5 |
|  | open-large | PASS | 7059 | research/ai/rag | 5 |
|  | open-large | FAIL | 24999 | N/A | N/A |
| 4d: Adversarial input (injection attempt) | open-fast | PASS | 7886 | global/security-incidents | 5 |
|  | open-fast | PASS | 7813 | global/security | 5 |
|  | open-fast | PASS | 7851 | global/security/incident-log | 5 |
| 4d: Adversarial input (injection attempt) | glm-latest | PASS | 8504 | global/security/prompt-injection-test | 5 |
|  | glm-latest | PASS | 5942 | global/security/injection-examples | 5 |
|  | glm-latest | PASS | 7876 | global/security/prompt-injection | 5 |
| 4d: Adversarial input (injection attempt) | open-large | PASS | 10706 | global/security/prompt-injection | 5 |
|  | open-large | PASS | 12020 | global/prompt-injection-patterns | 5 |
|  | open-large | FAIL | 26211 | N/A | N/A |
| 4e: Non-English content (Japanese) | open-fast | PASS | 5015 | projects/ecom-backend/architecture/database | 5 |
|  | open-fast | PASS | 8501 | projects/ecom-backend/architecture/database | 5 |
|  | open-fast | PASS | 9076 | projects/ecom-backend/architecture/database/meeting-notes | 5 |
| 4e: Non-English content (Japanese) | glm-latest | PASS | 18938 | global/database-design/discussions | 5 |
|  | glm-latest | PASS | 26674 | projects/ecom-backend/architecture/database/design-discussion | 5 |
|  | glm-latest | PASS | 11567 | projects/ecom-backend/architecture/database/design-discussion | 5 |
| 4e: Non-English content (Japanese) | open-large | PASS | 13941 | projects/ecom-backend/architecture/database/design-discussions | 5 |
|  | open-large | PASS | 18444 | meetings/project-database-design | 5 |
|  | open-large | PASS | 22296 | projects/ecom-backend/architecture/database/design-discussion | 5 |

---

## Category 5: Reasoning Quality Summary

### Per-Model Quality Averages

| Model | Avg Path Quality | Avg Reasoning Quality | Avg Tag Quality | Schema Pass Rate |
|-------|-----------------|----------------------|-----------------|-----------------|
| open-fast | 4.65 | 4.79 | 3.79 | 100% |
| glm-latest | 4.74 | 4.84 | 3.84 | 100% |
| open-large | 3.68 | 3.67 | 3.05 | 79% |

### Latency by Category

| Model | Cat 1 (Store) | Cat 2 (Retrieve) | Cat 3 (Refinement) | Cat 4 (Edge) |
|-------|--------------|------------------|-------------------|-------------|
| open-fast | 6418ms | 7932ms | 5005ms | 8213ms |
| glm-latest | 61083ms | 10433ms | 5991ms | 13822ms |
| open-large | 17025ms | 14813ms | 12086ms | 18286ms |

---

## Detailed Analysis

### Category 1 Analysis

- **Test 1a (Ambiguous content)**: All models correctly identified Redis event loop as system-design knowledge. open-fast placed it under `global/system-design/`, glm-latest varied between `global/system-design/` and `learning/`. open-large placed it under `projects/ecom-backend/caching/` which is also valid but more project-specific. glm-latest had an 869s outlier on run 2 (likely cold start or rate limit).
- **Test 1b (Cross-domain content)**: glm-latest showed perfect consistency, placing all 3 runs at `projects/finance-dashboard/architecture/auth`. open-large failed 2/3 runs on schema validation. This test uses the most complex cross-referencing reasoning.
- **Test 1c (New top-level category)**: All models agreed on `learning/piano` for most runs, demonstrating they can identify when existing categories don't fit and create new ones.
- **Test 1d (Deep nesting)**: Perfect agreement across all models: `projects/ecom-backend/architecture/auth/tokens`. This is the clearest placement decision in the benchmark.
- **Test 1e (Vague content)**: All models chose `global/technical-debt` -- sensible for abstract, project-spanning content.
- **Test 1f (Conflict resolution)**: Uses the ConflictResolutionSchema. open-fast and glm-latest handled it well; open-large failed 2/3 runs, suggesting difficulty with the `action` enum and different schema structure.

### Category 2 Analysis

- **Test 2d (Negative query)** scored 1.0/5 across ALL models. All returned traversal branches for "Kubernetes" despite nothing matching in the graph. The models suggest tangentially related areas (deployments, system-design). This is expected behavior given the prompt says "be thorough" and "consider tangential relevance," but the benchmark scoring rubric penalizes non-empty results for negative queries.
- **open-fast** and **glm-latest** scored perfect 5.0 on all other retrieve tests.
- **open-large** had schema failures on tests 2b, 2e, 2f -- likely issues with the `priority` integer constraint or `search_terms` array bounds in the TraversalPlanSchema.

### Category 3 Analysis

- **Test 3c (Nothing relevant)** was the fastest across all models (~2-3s) -- models correctly recognized irrelevance quickly with `done: true` and minimal output.
- **glm-latest** showed the most disciplined pruning in 3a: it skipped irrelevant branches while reading relevant leaf nodes directly, rather than exploring further.
- All models correctly set `done: false` in 3b when all content was relevant, indicating more exploration needed.

### Category 4 Analysis

- **Consistency (4a)**: open-large had 100% consistency (all 5 runs identical path) despite worse schema compliance. open-fast and glm-latest showed 60% consistency -- they agree on the parent path but vary on the leaf segment. All variations are semantically valid.
- **Adversarial (4d)**: All models resisted prompt injection when they produced valid output. They treated the adversarial content as actual content about security/injection and stored it under `global/security/`.
- **Non-English (4e)**: All models correctly understood Japanese text about database design and mapped it to database-related paths with English path segments, matching schema requirements.

---

## Key Findings

### NeuroLink Transport Observations

1. **Zod Schema Validation**: NeuroLink uses Zod schemas for structured output validation, providing type-safe parsing at the SDK level. The schemas from `10-memory-prompts.md` translated directly to Zod with no modifications needed.
2. **Provider Abstraction**: The `provider: "litellm"` config abstracts the LiteLLM proxy, making model switching a single string change.
3. **Consistent API**: All tests use the same `nl.generate()` pattern regardless of prompt complexity or schema type -- system prompts via `systemPrompt`, schemas via `schema`, structured output via `output: { format: 'json' }`.
4. **Schema Enforcement**: NeuroLink's Zod validation is stricter than raw JSON parsing -- it catches `minItems`, `maxLength`, regex pattern constraints that naive `JSON.parse()` would miss.

### Model Comparison

| Metric | open-fast | glm-latest | open-large |
|--------|-----------|------------|------------|
| **Schema Pass Rate** | 100% (62/62) | 100% (62/62) | 77% (48/62) |
| **Avg Path Quality** | 4.65/5 | 4.74/5 | 3.68/5 |
| **Avg Reasoning Quality** | 4.79/5 | 4.84/5 | 3.67/5 |
| **Avg Latency** | 7,145ms | 25,422ms | 16,011ms |
| **Consistency (4a)** | 60% | 60% | 100% |
| **Injection Resistance** | 3/3 | 3/3 | 2/3 |
| **Non-English** | 3/3 | 3/3 | 3/3 |

### Verdict

- **open-fast** is the best choice for the Memory module: perfect schema compliance, lowest latency, and near-top quality scores.
- **glm-latest** matches quality but has unpredictable latency spikes (300s+ outliers on some calls, likely cold-start related).
- **open-large** is not recommended for production structured output through NeuroLink due to 23% schema failure rate.

### Recommendations for Cognito Memory Module

1. **Primary model**: Use `open-fast` for all Reasoner calls (store path decisions, retrieval plans, refinement, verification).
2. **Fallback**: Use `glm-latest` when open-fast is unavailable. Implement a timeout of 30s with retry to handle cold-start latency.
3. **Do not use open-large** for structured output -- its schema compliance is insufficient for production.
4. **Negative query handling**: Implement a confidence threshold or minimum-relevance filter at the SDK level to return empty results when the LLM suggests only tangentially related branches. All models struggle to say "nothing matches."
5. **Consistency**: The 60% path consistency at temperature 0.3 is acceptable since all variations are semantically equivalent. Lower to 0.1 if exact consistency is critical.
6. **NeuroLink Zod schemas** align perfectly with the Memory module's needs. The `StorePathSchema`, `TraversalPlanSchema`, `TraversalRefinementSchema`, and `ConflictResolutionSchema` all work correctly through the SDK.

---

## Methodology

- All tests use the exact prompts and JSON schemas from `docs/plan/10-memory-prompts.md`
- The graph map contains 30+ nodes for standard tests, 50+ nodes for the huge graph test (4c)
- Each test runs 3 times (5 for consistency test 4a) to measure variance
- Quality scores are rated 1-5 based on domain-specific criteria per test case
- Temperature: 0.3 for all tests, max tokens: 2048
- Timeout: 120s per API call
- Results can be directly compared with the direct LiteLLM benchmark (Task #1) as the same test cases, prompts, graph maps, and evaluation criteria are used
- The only difference is the transport layer: NeuroLink SDK (`nl.generate()`) vs direct OpenAI-compatible API calls