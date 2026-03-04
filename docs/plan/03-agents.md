# Agents

## Role

Agents are the workers. Each agent is a Tokio async task that receives a task + context from the scheduler, runs inference against a model, and returns a result.

They do not poll. They do not decide what to work on. The orchestrator pushes work to them.

## Agent Types

```mermaid
graph TB
    ROUTER["Agent Router"]

    CODE["Code Agent<br/>Code-focused LLM<br/>Backend, frontend, reviews"]
    REASON["Reasoning Agent<br/>General-purpose LLM<br/>Architecture, planning"]
    MARKET["Marketing Agent<br/>Instruction-tuned LLM<br/>Copy, campaigns, strategy"]
    FINANCE["Finance Agent<br/>General-purpose LLM<br/>Bookkeeping, projections"]
    CLOUD_A["Cloud Agent<br/>Cloud LLM API<br/>Complex reasoning (escalation)"]

    ROUTER --> CODE
    ROUTER --> REASON
    ROUTER --> MARKET
    ROUTER --> FINANCE
    ROUTER --> CLOUD_A
```

| Type | Domain | Model Category | Runs On |
|------|--------|----------------|---------|
| `code` | Dev (backend, frontend, review) | Code-focused LLM (configurable) | Local GPU |
| `reason` | Architecture, planning, analysis | General-purpose LLM (configurable) | Local GPU |
| `market` | Marketing copy, campaigns | Instruction-tuned LLM (configurable) | Local GPU |
| `finance` | Bookkeeping, projections | General-purpose LLM (configurable) | Local GPU |
| `cloud` | Complex multi-step reasoning | Any cloud LLM (configurable) | Remote API |

## Agent Lifecycle

<img src="assets/agent-lifecycle.svg" alt="Agent lifecycle state machine" width="780"/>

## Routing Logic

```mermaid
flowchart TD
    TASK["Incoming Task<br/>type: code<br/>project: ecom-backend"]
    CHECK_TYPE["Filter agents by<br/>task_type match"]
    CHECK_STATUS["Filter by status == idle"]
    CHECK_DEVICE["Filter by device online"]
    RANK["Rank by:<br/>1. Affinity to project<br/>2. Model capability<br/>3. Current load"]
    ASSIGN["Assign to top-ranked agent"]
    NONE["No agent available<br/>→ back to queue"]

    TASK --> CHECK_TYPE --> CHECK_STATUS --> CHECK_DEVICE --> RANK
    RANK -->|"found"| ASSIGN
    RANK -->|"none"| NONE
```

## Agent Execution Sequence

```mermaid
sequenceDiagram
    participant Scheduler
    participant Agent
    participant LLM as "synapse-llm<br/>(via NeuroLink)"
    participant Memory as "Memory Service"

    Scheduler->>Agent: push(task + merged_context)<br/>task carries user_id from original request
    Agent->>Agent: build prompt (system + context + task)
    Agent->>LLM: generator.generate(request)
    LLM-->>Agent: response

    alt response is good
        Agent->>Memory: POST /store (user_id, result)
        Note over Memory: LLM path decision → PostgreSQL + filesystem
        Agent-->>Scheduler: Done(result)
    else response needs refinement
        Agent->>Agent: add critique to prompt
        Agent->>LLM: generator.generate(request retry)
        LLM-->>Agent: refined response
        Agent->>Memory: POST /store (user_id, result)
        Agent-->>Scheduler: Done(result)
    else model can't handle it
        Agent-->>Scheduler: Escalate
        Scheduler->>Scheduler: reroute to Cloud agent
    end
```

## Cloud Escalation Path

Cloud LLMs are not the default. They are the fallback for tasks that exceed local model capability.

```mermaid
flowchart TD
    TASK["Complex Task"]
    LOCAL["Try Local Model"]
    EVAL["Evaluate Output<br/>confidence / quality check"]
    OK["Good enough?"]
    STORE["Store & Complete"]
    CLOUD["Send to Cloud Agent"]
    CLOUD_RESP["Cloud LLM Response"]

    TASK --> LOCAL --> EVAL --> OK
    OK -->|"yes"| STORE
    OK -->|"no"| CLOUD --> CLOUD_RESP --> STORE
```

Escalation triggers:
- Agent self-reports low confidence
- Output fails a validation check (e.g., code doesn't parse)
- Task is explicitly tagged `require_cloud: true`

## LLM Integration

Agents call LLMs via the **`synapse-llm` crate**, which routes all calls through **NeuroLink** (a separate service running on port 3100). Agents use the `Generator` trait for free-text tasks and the `Reasoner` trait when structured JSON output is needed.

```rust
// Agent calls synapse-llm trait — never calls a model directly
let response = generator.generate(GenerateRequest {
    instruction: "Rewrite the auth module...",
    context: merged_context,
    input: task.description,
    max_tokens: Some(4096),
}).await?;
```

Model selection, provider routing, failover, and streaming are all handled by NeuroLink. Agent code never specifies a model or endpoint. Swapping models or providers is a config change in `synapse.toml`.
