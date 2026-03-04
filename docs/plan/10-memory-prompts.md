# Memory Module — Prompts, Schemas, and Interaction Patterns

> Complete specification of all LLM interactions within the Memory module: store, retrieve, summarization, and background verification.

## Overview

The Memory module uses the `synapse-llm` crate through four interfaces:

| Interface | Memory Use |
|-----------|-----------|
| **Reasoner** | Path decisions (store), traversal plans (retrieve), background verification |
| **Generator** | Node summaries, content summarization, ancestor summary updates |
| **Embedder** | Vector generation for node content and queries |
| **Extractor** | Context extraction from binary files (images, PDFs, audio, video) |

All Reasoner calls use structured JSON output with schema validation. Generator calls return free text. This document specifies every prompt, schema, and interaction flow.

---

## 1. Graph Map Format

The graph map is the compact representation of the knowledge graph injected into prompts. The LLM uses it to understand the current graph structure and make path decisions.

### Format Specification

```
<graph_map>
path/segment/ -- "Node summary text"
  child_a/ -- "Child A summary"
    grandchild/ -- "Grandchild summary"
  child_b/ -- "Child B summary"
another_root/ -- "Another root summary"
  leaf_node -- "Leaf summary (no trailing slash = leaf)"
</graph_map>
```

**Rules:**

1. Indentation is 2 spaces per depth level.
2. Each line is: `{indent}{path_segment}/ -- "{summary}"` for intermediate nodes, `{indent}{path_segment} -- "{summary}"` for leaves.
3. Trailing `/` indicates the node has children.
4. Summaries are enclosed in double quotes.
5. Only the segment name is shown, not the full path. The full path is reconstructed from indentation.
6. The map is depth-limited (default: 3 levels from root; configurable per operation).

### Example

```
<graph_map>
projects/
  ecom-backend/ -- "E-commerce backend, Rust, JWT auth, PostgreSQL"
    architecture/ -- "System design decisions"
    bugs/ -- "Known issues and investigations"
    deployments/ -- "CI/CD and infrastructure"
  marketing-site/ -- "Next.js marketing site"
    content/ -- "Copy and campaigns"
global/
  typescript -- "TypeScript coding preferences and patterns"
  finances/ -- "Personal finance tracking"
    q1-projections -- "Q1 2026 financial projections"
planning/
  vacation -- "2026 trip planning"
</graph_map>
```

### Generation

The graph map is built from a query like:

```sql
SELECT path, summary, nlevel(path) AS depth,
       EXISTS (SELECT 1 FROM nodes c WHERE c.path ~ (n.path::text || '.*{1}')::lquery) AS has_children
FROM nodes n
WHERE nlevel(path) <= $max_depth
ORDER BY path;
```

The SDK formats this into the indented text representation before injecting it into prompts. The LLM never sees SQL or raw database output.

### Expanded Branch View

When the LLM needs to see deeper into a specific branch (during retrieve refinement or store into a deep area), an expanded view is provided:

```
<graph_map_branch path="projects/ecom-backend/architecture">
auth/ -- "JWT-based authentication approach"
  tokens -- "Token rotation and refresh strategy"
  middleware -- "Auth middleware implementation"
database/ -- "Database design and migrations"
caching -- "Redis caching strategy"
</graph_map_branch>
```

This shows children of a specific node without repeating the full graph.

---

## 2. Store Operation

The store operation determines where in the graph to place new content. It involves one Reasoner call (path decision) and optionally one or more Generator calls (summaries).

### 2.1 Store — Path Decision

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are a knowledge graph organizer. Your task is to decide where in a hierarchical knowledge graph a piece of information should be stored.

You will receive:
- A graph map showing the current structure of the knowledge graph (paths and summaries)
- The content the user wants to store
- Optional metadata about the content (source, type, tags)

Your job is to:
1. Analyze the content and determine its topic, category, and relationships
2. Find the best location in the existing graph, OR propose a new path if nothing fits
3. Return a structured path decision

Rules:
- Prefer placing content under existing nodes when there is a clear fit
- Do not create deeply nested paths unless the content truly requires sub-categorization — prefer 2-4 levels of depth
- Path segments must be lowercase, use hyphens for multi-word segments (e.g., "ecom-backend", "auth-tokens")
- Path segments must be concise (1-3 words) and descriptive
- If the content spans multiple topics, choose the primary topic for placement; cross-references can be added via tags
- If the graph is empty, create a sensible top-level category
- The node summary must accurately describe what is stored at this node — it is used for future navigation
- content_type must reflect the nature of the content, not its format
```

**User Prompt (context + input):**

```
<graph_map>
{graph_map}
</graph_map>

<content_to_store>
{user_input}
</content_to_store>

<attached_files>
{file_descriptions}
</attached_files>

<metadata>
source: {source}
timestamp: {timestamp}
</metadata>

Decide where this content should be stored in the knowledge graph. If no existing path is a good fit, propose a new one.
```

Notes:
- `{graph_map}` is the formatted graph map (section 1).
- `{user_input}` is the raw text content the user wants to store.
- `{file_descriptions}` is a list of attached files with their extracted context (from the Extractor). Omitted entirely if no files are attached.
- `{source}` and `{timestamp}` are optional metadata. The `<metadata>` block is omitted if no metadata is provided.

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["path", "create_nodes", "node_summary", "content_type", "tags", "reasoning"],
  "additionalProperties": false,
  "properties": {
    "path": {
      "type": "string",
      "description": "Full target path where the content should be stored, using '/' as separator. Example: 'projects/ecom-backend/architecture/auth'",
      "pattern": "^[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)*$"
    },
    "create_nodes": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["segment", "summary"],
        "additionalProperties": false,
        "properties": {
          "segment": {
            "type": "string",
            "description": "The path segment name to create"
          },
          "summary": {
            "type": "string",
            "description": "Brief summary for this intermediate node (used for future navigation)"
          }
        }
      },
      "description": "Nodes that need to be created along the path, in order from shallowest to deepest. Empty array if all nodes already exist."
    },
    "node_summary": {
      "type": "string",
      "description": "A concise summary of the content being stored at the target node. 1-2 sentences. This is the primary description used for graph navigation.",
      "maxLength": 300
    },
    "content_type": {
      "type": "string",
      "enum": ["decision", "document", "preference", "reference", "note", "plan", "log", "analysis"],
      "description": "The semantic type of the content"
    },
    "tags": {
      "type": "array",
      "items": {
        "type": "string",
        "pattern": "^[a-z0-9-]+$"
      },
      "minItems": 1,
      "maxItems": 10,
      "description": "Lowercase tags for filtering and cross-referencing"
    },
    "reasoning": {
      "type": "string",
      "description": "Brief explanation of why this path was chosen. Used for debugging and background verification."
    }
  }
}
```

### 2.2 Store — Edge Cases

**Empty graph:** When the graph map is empty, the system prompt remains the same. The user prompt changes:

```
<graph_map>
(empty — no nodes exist yet)
</graph_map>

<content_to_store>
{user_input}
</content_to_store>

This is the first piece of content being stored. Create an appropriate top-level category and path.
```

**Ambiguous placement — deep branch exploration:** If the LLM returns a path under an existing node that has deep children (depth > max_depth shown in the graph map), the SDK performs a second Reasoner call with an expanded branch view:

```
The initial path decision placed this content under "{parent_path}". Here is the detailed structure under that branch:

<graph_map_branch path="{parent_path}">
{expanded_children}
</graph_map_branch>

<content_to_store>
{user_input}
</content_to_store>

Refine the path. Should this content go into an existing sub-node, or should a new child be created at this level?
```

This uses the same response schema as the primary store decision.

**Update vs. create:** If the chosen path already exists and has content, the SDK detects this and makes a follow-up Reasoner call:

**System prompt:** (same as store path decision)

**User prompt:**

```
The path "{path}" already exists with the following content:

<existing_content>
Summary: {existing_summary}
Content type: {existing_content_type}
Tags: {existing_tags}
Stored at: {existing_timestamp}
</existing_content>

<new_content>
{user_input}
</new_content>

Should the new content:
1. REPLACE the existing content at this path
2. APPEND to the existing content at this path
3. Be stored at a SIBLING path (a new child under the same parent)
4. Be stored at a CHILD path (a new child under the existing node)

Decide the action and provide the updated or new path.
```

**Response schema (conflict resolution):**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["action", "path", "node_summary", "reasoning"],
  "additionalProperties": false,
  "properties": {
    "action": {
      "type": "string",
      "enum": ["replace", "append", "sibling", "child"]
    },
    "path": {
      "type": "string",
      "description": "The final target path. Same as original for replace/append, new path for sibling/child.",
      "pattern": "^[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)*$"
    },
    "node_summary": {
      "type": "string",
      "description": "Updated summary for the node after the action",
      "maxLength": 300
    },
    "create_nodes": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["segment", "summary"],
        "additionalProperties": false,
        "properties": {
          "segment": { "type": "string" },
          "summary": { "type": "string" }
        }
      },
      "description": "New nodes to create (only for sibling/child actions)"
    },
    "reasoning": {
      "type": "string"
    }
  }
}
```

### 2.3 Store — Interaction Flow

```
User calls store(input, metadata)
    │
    ├─ If input has files:
    │   └─ Extractor.extract(file_bytes, media_type) for each file
    │      └─ Returns: { context, summary } per file
    │
    ├─ Build graph map (SQL query, format to text)
    │
    ├─ Reasoner.reason(store_prompt, graph_map + input)
    │   └─ Returns: { path, create_nodes, node_summary, content_type, tags, reasoning }
    │
    ├─ If path has children beyond graph map depth:
    │   ├─ Fetch expanded branch view
    │   └─ Reasoner.reason(refinement_prompt, expanded_branch + input)
    │       └─ Returns: refined { path, create_nodes, ... }
    │
    ├─ If path already exists with content:
    │   └─ Reasoner.reason(conflict_prompt, existing + new content)
    │       └─ Returns: { action, path, node_summary, ... }
    │
    ├─ Graph Engine executes:
    │   ├─ Create missing nodes along path
    │   ├─ Store content (inline or filesystem based on size/type rules)
    │   ├─ Generator.generate(ancestor_summary_prompt) for affected ancestors
    │   └─ Embedder.embed(content_or_summary)
    │
    └─ Queue background verification job
```

---

## 3. Retrieve Operation

Retrieval is multi-step: an initial traversal plan, followed by iterative refinement as the LLM sees node summaries at each level.

### 3.1 Retrieve — Initial Traversal Plan

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are a knowledge graph navigator. Your task is to find information in a hierarchical knowledge graph based on a user query.

You will receive:
- A graph map showing the current structure of the knowledge graph (paths and summaries)
- A search query describing what the user is looking for

Your job is to:
1. Analyze the query to understand what information is being requested
2. Identify which branches of the graph are most likely to contain relevant information
3. Return a traversal plan listing the branches to explore, in priority order

Rules:
- You may select multiple branches if the query spans multiple topics
- Order branches by likelihood of containing relevant results (most likely first)
- Include a brief reason for each branch selection — this aids debugging
- If no branch seems relevant, return an empty traversal list with an explanation
- Also suggest search terms for vector similarity fallback
- Be thorough: consider both direct matches and tangential relevance
```

**User Prompt (context + input):**

```
<graph_map>
{graph_map}
</graph_map>

<query>
{user_query}
</query>

Identify which branches of the knowledge graph should be explored to answer this query.
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["traversal", "search_terms", "reasoning"],
  "additionalProperties": false,
  "properties": {
    "traversal": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["path", "reason", "priority"],
        "additionalProperties": false,
        "properties": {
          "path": {
            "type": "string",
            "description": "Path of the branch to explore"
          },
          "reason": {
            "type": "string",
            "description": "Why this branch is likely relevant to the query"
          },
          "priority": {
            "type": "integer",
            "minimum": 1,
            "description": "Priority order (1 = most likely, higher = less likely)"
          }
        }
      },
      "description": "Branches to explore, ordered by relevance"
    },
    "search_terms": {
      "type": "array",
      "items": { "type": "string" },
      "minItems": 1,
      "maxItems": 5,
      "description": "Terms for vector similarity fallback search"
    },
    "reasoning": {
      "type": "string",
      "description": "Overall reasoning about where the answer is likely to be found"
    }
  }
}
```

### 3.2 Retrieve — Traversal Refinement

After the initial plan, the SDK fetches children of each planned branch and feeds their summaries back to the LLM. This is the iterative "go deeper or skip" step.

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are navigating a knowledge graph to find information. You have identified a branch to explore. Now you can see the children of that branch with their summaries.

Decide which children to explore further (go deeper) and which to skip. You may also decide to read the content of specific leaf nodes.

Rules:
- Explore nodes that are relevant to the query
- Skip nodes that are clearly irrelevant
- If a node is a leaf (no trailing '/'), you can request its content be read
- If a node has children (trailing '/'), you can request to go deeper
- You can select multiple nodes at each level
- Stop going deeper when summaries indicate the content is not relevant
```

**User Prompt (context + input):**

```
<query>
{user_query}
</query>

<current_branch path="{branch_path}">
{children_with_summaries}
</current_branch>

Which children should be explored further? Which leaf nodes should be read?
```

Where `{children_with_summaries}` uses the same graph map branch format:

```
auth/ -- "JWT-based authentication approach"
  tokens -- "Token rotation and refresh strategy"
  middleware -- "Auth middleware implementation"
database/ -- "Database design and migrations"
caching -- "Redis caching strategy"
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["explore", "read", "skip", "done"],
  "additionalProperties": false,
  "properties": {
    "explore": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["path", "reason"],
        "additionalProperties": false,
        "properties": {
          "path": {
            "type": "string",
            "description": "Full path of the node to explore deeper"
          },
          "reason": {
            "type": "string",
            "description": "Why this node should be explored"
          }
        }
      },
      "description": "Intermediate nodes to explore further (go one level deeper)"
    },
    "read": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["path", "reason"],
        "additionalProperties": false,
        "properties": {
          "path": {
            "type": "string",
            "description": "Full path of the leaf node to read"
          },
          "reason": {
            "type": "string",
            "description": "Why this node's content should be read"
          }
        }
      },
      "description": "Leaf nodes whose content should be retrieved and returned"
    },
    "skip": {
      "type": "array",
      "items": {
        "type": "string",
        "description": "Full path of node to skip"
      },
      "description": "Nodes deemed irrelevant to the query"
    },
    "done": {
      "type": "boolean",
      "description": "True if enough relevant content has been identified and no further exploration is needed"
    }
  }
}
```

### 3.3 Retrieve — Result Ranking

After collecting content from all explored nodes and vector search results, a final Reasoner call ranks and filters the results.

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are ranking search results from a knowledge graph. You have collected content from multiple nodes and vector search hits in response to a user query.

Your job is to:
1. Rank the results by relevance to the query
2. Filter out results that are not actually relevant (false positives)
3. Provide a brief relevance explanation for each included result
```

**User Prompt (context + input):**

```
<query>
{user_query}
</query>

<results>
{indexed_results}
</results>

Rank these results by relevance to the query. Exclude any that are not relevant.
```

Where `{indexed_results}` is formatted as:

```
[1] path: projects/ecom-backend/architecture/auth
    summary: JWT-based authentication approach
    content_preview: "We decided to use RS256 for JWT signing because..."
    source: graph_traversal

[2] path: global/typescript
    summary: TypeScript coding preferences and patterns
    content_preview: "Always use strict mode. Prefer interfaces over types..."
    source: vector_search (score: 0.82)
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["ranked_results"],
  "additionalProperties": false,
  "properties": {
    "ranked_results": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["result_index", "relevance", "explanation"],
        "additionalProperties": false,
        "properties": {
          "result_index": {
            "type": "integer",
            "description": "The index number from the results list"
          },
          "relevance": {
            "type": "string",
            "enum": ["high", "medium", "low"],
            "description": "Relevance level to the query"
          },
          "explanation": {
            "type": "string",
            "description": "Brief explanation of why this result is relevant"
          }
        }
      },
      "description": "Results ordered by relevance (most relevant first). Irrelevant results are excluded entirely."
    }
  }
}
```

### 3.4 Retrieve — Interaction Flow

```
User calls retrieve(query)
    │
    ├─ Build graph map (SQL query, format to text)
    │
    ├─ Reasoner.reason(traversal_plan_prompt, graph_map + query)
    │   └─ Returns: { traversal: [...], search_terms: [...] }
    │
    ├─ For each branch in traversal (ordered by priority):
    │   ├─ Fetch children of the branch from DB
    │   ├─ Reasoner.reason(refinement_prompt, children_summaries + query)
    │   │   └─ Returns: { explore: [...], read: [...], skip: [...], done }
    │   ├─ For each node in "explore": recurse (fetch children, refine again)
    │   ├─ For each node in "read": fetch full content from DB/filesystem
    │   └─ If done == true: stop exploring further branches
    │
    ├─ Vector search fallback:
    │   ├─ Embedder.embed(query) → query_vector
    │   ├─ Search within identified subtrees first
    │   └─ If few results, search globally
    │
    ├─ Merge graph traversal results + vector search results
    │
    ├─ Reasoner.reason(ranking_prompt, merged_results + query)
    │   └─ Returns: { ranked_results: [...] }
    │
    └─ Return ranked results to caller
```

**Depth limits:** Refinement recursion is capped at 5 levels to prevent runaway traversal. If the recursion limit is hit, remaining nodes are included based on summary relevance without further LLM calls.

**Token budget:** The total content collected across all nodes is capped at a configurable limit (default: 50,000 tokens). If this limit is approached, the SDK stops reading additional nodes and proceeds to ranking with what it has.

---

## 4. Summarization Prompts

Summarization uses the Generator interface (free text output, no schema needed).

### 4.1 Node Summary Generation

Used when a new leaf node is created to generate its summary from its content.

**Interface:** Generator

**Instruction:**

```
Write a concise summary (1-2 sentences, max 300 characters) of the following content. The summary should capture the core topic and key details so that someone navigating a knowledge graph can quickly understand what this node contains without reading the full content.
```

**Context:**

```
Path: {node_path}
Content type: {content_type}
```

**Input:**

```
{content_text_or_extracted_context}
```

**Max tokens:** 100

### 4.2 Ancestor Summary Update

When a new child is added to a node, the ancestor's summary may need updating to reflect the new content beneath it.

**Interface:** Generator

**Instruction:**

```
Update the summary of a knowledge graph node to reflect its current children. The summary should describe what information lives beneath this node, not enumerate every child. Keep it to 1-2 sentences, max 300 characters.
```

**Context:**

```
Node path: {ancestor_path}
Current summary: "{current_summary}"
```

**Input:**

```
Children:
{child_list_with_summaries}

A new child was just added:
  {new_child_segment} -- "{new_child_summary}"

Write an updated summary for the parent node that reflects all its children including the new one.
```

Where `{child_list_with_summaries}` is:

```
architecture/ -- "System design decisions"
bugs/ -- "Known issues and investigations"
deployments/ -- "CI/CD and infrastructure"
```

**Max tokens:** 100

### 4.3 Content Summarization (Large Text)

When text content exceeds 100KB, it is stored in the filesystem and a summary is generated for the node's inline `content` field.

**Interface:** Generator

**Instruction:**

```
Summarize the following document for storage in a knowledge graph. The summary will be used for navigation and search. Capture the key points, decisions, and conclusions. Keep the summary under 2000 characters.
```

**Context:**

```
Path: {node_path}
Filename: {filename}
Content type: {content_type}
```

**Input:**

```
{full_text_content}
```

Note: If the text exceeds the LLM's context window, it is chunked and summarized iteratively — first summarize each chunk, then summarize the summaries. The SDK handles this chunking logic; the prompt is the same for each chunk.

**Max tokens:** 500

---

## 5. Background Verification Prompts

Background verification runs asynchronously after store operations. It reviews recent placements and graph structure for quality issues.

### 5.1 Path Correctness Check

Reviews whether a recently stored piece of content was placed at the right location.

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are auditing a knowledge graph. A piece of content was recently stored and you need to verify it was placed at the correct location.

Consider:
- Does the path accurately reflect the content's topic?
- Is the depth appropriate (not too shallow, not unnecessarily deep)?
- Is the node summary accurate?
- Would a different location better serve future retrieval?

If the placement is correct, say so. If it should be moved, suggest the better path.
```

**User Prompt (context + input):**

```
<graph_map>
{graph_map}
</graph_map>

<recently_stored>
Path: {stored_path}
Summary: "{node_summary}"
Content type: {content_type}
Tags: {tags}
Content preview: "{content_preview}"
Reasoning at store time: "{store_reasoning}"
</recently_stored>

Is this content placed correctly? If not, where should it be moved?
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["correct", "reasoning"],
  "additionalProperties": false,
  "properties": {
    "correct": {
      "type": "boolean",
      "description": "Whether the current placement is acceptable"
    },
    "suggested_path": {
      "type": "string",
      "description": "Better path if current placement is incorrect. Omit if correct.",
      "pattern": "^[a-z0-9][a-z0-9-]*(/[a-z0-9][a-z0-9-]*)*$"
    },
    "suggested_summary": {
      "type": "string",
      "description": "Updated summary if the current one is inaccurate. Omit if fine."
    },
    "reasoning": {
      "type": "string",
      "description": "Explanation of the audit decision"
    }
  }
}
```

### 5.2 Duplicate Detection

Scans for nodes that represent the same or overlapping information.

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are auditing a knowledge graph for duplicate or overlapping content. You will see a list of nodes with their paths, summaries, and content previews.

Identify pairs or groups of nodes that:
1. Store the same information in different locations
2. Have significant content overlap that should be merged
3. Represent the same topic but were created at different times

Do NOT flag nodes as duplicates just because they are related — they must contain substantially overlapping information.
```

**User Prompt (context + input):**

```
<nodes>
{node_list_with_previews}
</nodes>

Identify any duplicate or overlapping nodes that should be merged.
```

Where `{node_list_with_previews}` is:

```
[1] path: projects/ecom-backend/architecture/auth
    summary: "JWT-based authentication approach"
    content_preview: "We use RS256 for JWT signing. Tokens expire after 15 minutes..."
    tags: [jwt, auth, rs256]

[2] path: global/auth-patterns
    summary: "Authentication patterns and preferences"
    content_preview: "Prefer JWT with RS256 signing. Short-lived access tokens..."
    tags: [jwt, auth, patterns]
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["duplicates"],
  "additionalProperties": false,
  "properties": {
    "duplicates": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["node_indices", "overlap_type", "recommendation", "reasoning"],
        "additionalProperties": false,
        "properties": {
          "node_indices": {
            "type": "array",
            "items": { "type": "integer" },
            "minItems": 2,
            "description": "Indices of the duplicate/overlapping nodes"
          },
          "overlap_type": {
            "type": "string",
            "enum": ["exact_duplicate", "significant_overlap", "same_topic_different_time"],
            "description": "The nature of the duplication"
          },
          "recommendation": {
            "type": "string",
            "enum": ["merge", "keep_both", "delete_one"],
            "description": "Recommended action"
          },
          "keep_path": {
            "type": "string",
            "description": "Which path to keep (for merge/delete_one). Omit for keep_both."
          },
          "reasoning": {
            "type": "string"
          }
        }
      },
      "description": "Groups of duplicate or overlapping nodes. Empty array if no duplicates found."
    }
  }
}
```

### 5.3 Reorganization Suggestions

Reviews the overall graph structure for structural issues — branches that are too deep, too shallow, or poorly organized.

**Interface:** Reasoner

**System Prompt (instruction):**

```
You are auditing the structure of a knowledge graph. Review the graph for structural issues:

1. Branches that are too deep (> 6 levels) and should be flattened
2. Categories with only one child that should be collapsed into the parent
3. Sibling nodes that should be grouped under a new intermediate category
4. Top-level categories that are too broad or too narrow
5. Inconsistent naming patterns among siblings

Only suggest changes that meaningfully improve navigability. Do not suggest changes for the sake of change.
```

**User Prompt (context + input):**

```
<graph_map depth="full">
{full_graph_map}
</graph_map>

<graph_stats>
Total nodes: {total_nodes}
Max depth: {max_depth}
Average children per intermediate node: {avg_children}
Nodes with only one child: {single_child_nodes}
</graph_stats>

Suggest reorganization improvements for this knowledge graph, if any.
```

**Response JSON Schema:**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["suggestions"],
  "additionalProperties": false,
  "properties": {
    "suggestions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["issue_type", "affected_paths", "description", "proposed_action", "impact"],
        "additionalProperties": false,
        "properties": {
          "issue_type": {
            "type": "string",
            "enum": ["too_deep", "single_child", "needs_grouping", "too_broad", "too_narrow", "naming_inconsistency"],
            "description": "The type of structural issue"
          },
          "affected_paths": {
            "type": "array",
            "items": { "type": "string" },
            "description": "Paths affected by this issue"
          },
          "description": {
            "type": "string",
            "description": "Human-readable description of the issue"
          },
          "proposed_action": {
            "type": "string",
            "description": "What should be done to fix the issue"
          },
          "impact": {
            "type": "string",
            "enum": ["low", "medium", "high"],
            "description": "How much this issue affects graph navigability"
          }
        }
      },
      "description": "Structural improvement suggestions. Empty array if the graph is well-organized."
    }
  }
}
```

### 5.4 Background Verification — Interaction Flow

```
Background verification job (triggered after store)
    │
    ├─ Collect recent store operations (last N operations or last T minutes)
    │
    ├─ For each recent store:
    │   ├─ Build graph map
    │   ├─ Reasoner.reason(path_correctness_prompt)
    │   │   └─ Returns: { correct, suggested_path?, reasoning }
    │   └─ If not correct:
    │       └─ Execute move: update node path, update ancestors
    │
    ├─ Duplicate detection (batched):
    │   ├─ Query nodes with similar embeddings (vector similarity > 0.9)
    │   ├─ Reasoner.reason(duplicate_detection_prompt, candidate_pairs)
    │   │   └─ Returns: { duplicates: [...] }
    │   └─ For each duplicate group:
    │       └─ Execute merge/delete based on recommendation
    │
    ├─ Reorganization check (periodic, not every store):
    │   ├─ Build full graph map
    │   ├─ Reasoner.reason(reorg_prompt, full_graph_map + stats)
    │   │   └─ Returns: { suggestions: [...] }
    │   └─ For high-impact suggestions:
    │       └─ Queue reorganization tasks (manual approval or auto-apply based on config)
    │
    └─ Update affected ancestor summaries via Generator
```

---

## 6. Token Budget and Cost Considerations

### Estimated token usage per operation

| Operation | LLM Calls | Estimated Input Tokens | Estimated Output Tokens |
|-----------|-----------|----------------------|------------------------|
| **Store** (simple) | 1 Reasoner + 1-2 Generator | ~1,500 + ~500 | ~200 + ~200 |
| **Store** (with conflict) | 2 Reasoner + 1-2 Generator | ~3,000 + ~500 | ~400 + ~200 |
| **Retrieve** (2-level) | 1 + 2 Reasoner + 1 Reasoner (rank) | ~4,500 | ~600 |
| **Retrieve** (3-level) | 1 + 3 Reasoner + 1 Reasoner (rank) | ~6,000 | ~800 |
| **Background: path check** | 1 Reasoner | ~2,000 | ~150 |
| **Background: duplicates** | 1 Reasoner | ~3,000 | ~300 |
| **Background: reorg** | 1 Reasoner | ~4,000 | ~400 |

### Cost control strategies

1. **Graph map caching:** The graph map does not change between consecutive operations within a short window. Cache it and invalidate on write.
2. **Batch verification:** Accumulate recent stores and verify in batches rather than individually.
3. **Reorg frequency:** Run reorganization checks at most once per hour or after N store operations, whichever comes first.
4. **Early termination:** During retrieval, stop exploring branches as soon as `done: true` is returned.
5. **Summary reuse:** Do not regenerate ancestor summaries if the new child's topic is already covered by the existing summary.

---

## 7. Error Handling

### Schema validation failure

If the LLM returns JSON that does not validate against the expected schema, the SDK:

1. Retries once with the same prompt plus an error correction suffix:

```
Your previous response did not match the required JSON schema. The validation error was:

{validation_error}

Please respond again with valid JSON matching the schema. Respond ONLY with the JSON object.
```

2. If the retry also fails, the operation returns an error to the caller. It does not silently fall back to a different behavior.

### Empty or nonsensical responses

If the LLM returns an empty response, a response that parses as valid JSON but contains nonsensical values (e.g., path with only special characters, empty tags array when minItems is 1), the SDK treats it the same as a schema validation failure and retries once.

### Timeout and rate limiting

Handled by the `synapse-llm` crate's retry/fallback logic (configured per capability). The Memory module does not implement its own retry logic for LLM calls — it relies on the LLM crate to handle transient failures.

---

## 8. Prompt Design Rationale

### Why separate system and user prompts

The system prompt (mapped to `instruction` in `ReasonRequest`) defines the LLM's role and rules. It is stable across calls of the same type. The user prompt (mapped to `context` + `input`) carries the dynamic data. This separation allows:

- System prompts to be cached by providers that support prompt caching
- Clear separation of "how to think" vs. "what to think about"
- Easier testing — swap the dynamic data without changing the behavioral contract

### Why structured JSON output

Free-text responses would require parsing and are brittle. By using the Reasoner interface with schema validation:

- Responses are guaranteed to be valid JSON matching the schema
- The SDK can process responses programmatically without NLP
- Edge cases (missing fields, wrong types) are caught at the LLM layer, not in business logic

### Why iterative retrieval instead of single-shot

A single-shot approach ("here's the whole graph, find everything relevant") would:

- Require sending the entire graph contents in one prompt (infeasible for large graphs)
- Not allow the LLM to make informed decisions about depth (it can't read content without fetching it)
- Miss the opportunity for early termination

The iterative approach (plan -> refine -> refine -> rank) uses more LLM calls but each call is focused and efficient, and total token usage is lower because irrelevant branches are pruned early.

### Why background verification is separate

Inline verification (checking placement correctness during the store operation itself) would double the latency of every store. By deferring verification to a background job:

- Store operations return quickly
- Verification can be batched across multiple recent operations
- The LLM has more context (it can see the whole graph, not just the immediate neighborhood)
- False placements are corrected without blocking the user
