# Orchestrator — Core + Thinker + Scheduler

## Responsibility

The orchestrator has three distinct layers:

| Layer | Crate | Answers |
|-------|-------|---------|
| **Core** | `synapse-core` | "Something happened — who handles it?" |
| **Thinker** | `synapse-thinker` | "What needs to be done, and where should it run?" |
| **Scheduler** | `synapse-scheduler` | "In what order, and is it done yet?" |

```mermaid
flowchart TD
    INPUT["Incoming Request"]

    subgraph Core["synapse-core"]
        PARSE["Parse & Validate"]
        ROUTE["Route to handler"]
    end

    subgraph Thinker["synapse-thinker"]
        CTX["Assemble Context<br/>(queries Memory)"]
        REASON["Reason:<br/>What work is needed?"]
        DECOMPOSE["Decompose into subtasks<br/>if complex"]
        PLACE["Placement Decision:<br/>Local or Sidecar?"]
    end

    subgraph Scheduler["synapse-scheduler"]
        ENQUEUE["Enqueue tasks"]
        STATE["Manage state machine"]
        DISPATCH["Dispatch:<br/>local agent or<br/>sidecar via WebSocket"]
    end

    INPUT --> PARSE --> ROUTE --> CTX --> REASON --> DECOMPOSE --> PLACE --> ENQUEUE --> STATE --> DISPATCH
```

---

## Thinker (`synapse-thinker`)

The Thinker is the reasoning layer. It sits between the Core (which receives requests) and the Scheduler (which manages execution). It does not touch the task queue — it produces a **plan** that the Scheduler executes.

### What the Thinker Does

1. **Context Assembly** — queries the Memory Manager for relevant graph structure + semantic history
2. **Task Analysis** — determines if a request is simple (single task) or complex (needs decomposition)
3. **Decomposition** — breaks complex requests into subtasks with dependency ordering
4. **Placement** — decides where each task should run: local, specific sidecar, or cloud

### Thinker Decision Flow

```mermaid
flowchart TD
    REQ["Request + Context"]
    SIMPLE{"Simple or<br/>Complex?"}

    subgraph Simple["Single Task"]
        S_PLACE["Pick execution target"]
        S_OUT["→ 1 TaskPlan"]
    end

    subgraph Complex["Multi-Step"]
        C_DECOMPOSE["Break into subtasks"]
        C_DEPS["Define dependencies<br/>(which tasks block which)"]
        C_PLACE["Pick target for each subtask"]
        C_OUT["→ N TaskPlans + dependency graph"]
    end

    REQ --> SIMPLE
    SIMPLE -->|"simple"| S_PLACE --> S_OUT
    SIMPLE -->|"complex"| C_DECOMPOSE --> C_DEPS --> C_PLACE --> C_OUT
```

### Placement Logic

The Thinker decides **where** each task runs based on device capabilities, load, and task requirements:

<p align="center">
  <img src="./assets/placement-logic.svg" alt="Thinker placement logic" width="880"/>
</p>

The Thinker queries the Device Registry to know what's online and what each device can do. It queries the Scheduler to know current load (how many tasks are running locally vs. on each sidecar).

### Thinker Output: TaskPlan

The Thinker doesn't create tasks in the database. It produces `TaskPlan` structs that the Scheduler then materialises:

```rust
struct TaskPlan {
    user: UserId,                // owner — carried from the original request
    title: String,
    description: String,
    task_type: TaskType,         // code, reason, market, finance
    project: ProjectId,
    target: ExecutionTarget,     // Local | Sidecar(DeviceId) | Cloud
    priority: i32,
    depends_on: Vec<usize>,     // indexes into the plan's task list
    input: serde_json::Value,
}

enum ExecutionTarget {
    Local,                       // run on this machine
    Sidecar(DeviceId),           // push to a specific device via WebSocket
    Cloud,                       // escalate to cloud LLM API
}

struct ExecutionPlan {
    tasks: Vec<TaskPlan>,        // ordered list
    // depends_on indexes reference positions in this vec
}
```

### Thinker Sequence

```mermaid
sequenceDiagram
    participant Core
    participant Thinker
    participant Memory
    participant DeviceReg as "Device Registry"
    participant Scheduler

    Core->>Thinker: "Rewrite auth module for ecom-backend" (user:alice)

    Note over Thinker: Step 1 — Gather context (user-scoped + global)
    Thinker->>Memory: query_context(user:alice, "auth ecom-backend")
    Memory-->>Thinker: MergedContext (alice's project tree + private + global decisions)

    Note over Thinker: Step 2 — Reason about work
    Thinker->>Thinker: This needs 3 subtasks:<br/>1. Analyse current auth code<br/>2. Design new JWT flow<br/>3. Implement changes

    Note over Thinker: Step 3 — Placement
    Thinker->>DeviceReg: get online devices + capabilities + load
    DeviceReg-->>Thinker: [{main: gpu, 2 tasks running}, {laptop: cpu, idle}]
    Thinker->>Thinker: Task 1 (analysis): local (needs GPU)<br/>Task 2 (design): laptop (CPU ok, offload)<br/>Task 3 (implement): local (needs GPU)

    Note over Thinker: Step 4 — Produce plan
    Thinker-->>Scheduler: ExecutionPlan { tasks: [T1, T2, T3], deps: T3→T1,T2 }
```

---

## Scheduler (`synapse-scheduler`)

The Scheduler takes `ExecutionPlan`s from the Thinker and handles the mechanical side: queuing, state transitions, dependency tracking, and dispatch.

It does **not** decide what to do or where to run it. That's the Thinker's job.

### What the Scheduler Does

1. **Materialise** — converts TaskPlans into real tasks via Memory service
2. **Queue** — maintains an in-memory priority queue (BTreeMap) backed by Memory service
3. **Dependency resolution** — a task is ready when all its `depends_on` tasks are `done`
4. **Dispatch** — sends tasks to the right place based on the `ExecutionTarget` from the Thinker
5. **State management** — tracks task lifecycle from pending → done/failed
6. **Result collection** — gathers results from both local agents and sidecars

### Task States

<p align="center">
  <img src="./assets/task-states.svg" alt="Task state machine" width="880"/>
</p>

### Dispatch: Local vs. Sidecar

<p align="center">
  <img src="./assets/dispatch-flow.svg" alt="Scheduler dispatch flow" width="800"/>
</p>

### Sidecar Task Protocol

When the Scheduler dispatches to a sidecar, it uses the existing WebSocket connection:

```mermaid
sequenceDiagram
    participant Scheduler
    participant WS as "WebSocket Server"
    participant Sidecar as "Sidecar Device"
    participant Memory

    Scheduler->>WS: dispatch(device_id, task_payload)
    WS->>Sidecar: {"type":"task_push", "task":{...}, "context":{...}}

    Note over Sidecar: Sidecar runs the task<br/>(has its own LLM or<br/>lightweight agent)

    Sidecar-->>WS: {"type":"task_result", "task_id":"...", "result":{...}}
    WS-->>Scheduler: TaskResult

    Scheduler->>Memory: update_task_status(done)
    Scheduler->>Memory: store_decision(result)
    Note over Memory: path decision → write to PostgreSQL + filesystem
```

### Full Task Assignment Sequence

```mermaid
sequenceDiagram
    participant API
    participant Core
    participant Thinker
    participant Memory
    participant DevReg as "Device Registry"
    participant Scheduler
    participant LocalAgent as "Local Agent"
    participant Sidecar as "Sidecar (WS)"

    API->>Core: POST /tasks (create request, user:alice)
    Core->>Thinker: process(request, user:alice)

    Thinker->>Memory: query_context(user:alice, "auth rewrite", project:ecom)
    Note over Memory: iterative retrieval<br/>(alice's graph + private + global decisions)
    Memory-->>Thinker: MergedContext

    Thinker->>DevReg: get device status + load
    DevReg->>Memory: list_devices(online)
    Memory-->>DevReg: devices
    DevReg-->>Thinker: device map

    Thinker->>Thinker: reason → decompose → place
    Thinker-->>Scheduler: ExecutionPlan(tasks + deps + targets)

    Scheduler->>Memory: create_task() for each task
    Scheduler->>Memory: relate_depends_on() for deps

    loop Scheduler tick (100ms)
        Scheduler->>Memory: get_pending_tasks_by_priority()
        Scheduler->>Scheduler: filter by deps resolved
    end

    alt target == Local
        Scheduler->>LocalAgent: push(task + context)
        LocalAgent-->>Scheduler: result
    else target == Sidecar
        Scheduler->>Sidecar: WS push(task + context)
        Sidecar-->>Scheduler: WS result
    else target == Cloud
        Scheduler->>LocalAgent: push to Cloud agent
        LocalAgent-->>Scheduler: result
    end

    Scheduler->>Memory: store_decision(user:alice, result)
    Note over Memory: LLM path decision → PostgreSQL write<br/>+ embedding + filesystem if large
    Scheduler->>Memory: update_task_status(done)
    Scheduler->>Core: task(s) complete
    Core->>API: notify (WebSocket)
```

---

## Internal Communication

<p align="center">
  <img src="./assets/internal-comms.svg" alt="Internal communication" width="880"/>
</p>

Memory is a **standalone service** (REST + gRPC). All modules call it over HTTP or gRPC — there is no shared in-process `Arc`. Only inter-module orchestration within the binary uses channels.

Channel types:

| Channel | Direction | Payload |
|---------|-----------|---------|
| `core → thinker` | Request to reason | `ThinkRequest` (includes `user_id`) |
| `thinker → scheduler` | Execution plan | `ExecutionPlan` |
| `thinker → devices` | Device/load query | `DeviceQuery` |
| `devices → thinker` | Device status | `DeviceStatus` |
| `scheduler → agent` | Local task assignment | `AgentTask` |
| `agent → scheduler` | Local task result | `AgentResult` |
| `scheduler → sidecar` | Remote task push | WebSocket message |
| `sidecar → scheduler` | Remote task result | WebSocket message |
| `scheduler → core` | Task status update | `TaskStatusEvent` |

Memory service calls (REST/gRPC at `http://localhost:3001`):

| Caller | Method | Purpose |
|--------|--------|---------|
| Thinker | `retrieve(user, query)` | Assemble context for reasoning |
| Scheduler | `store(user, task_result)` | Persist agent results |
| Scheduler | task status endpoints | Task lifecycle |
| Device Registry | device endpoints | Device state |
| API | list endpoints | Dashboard queries |

---

## Error Handling

- Tasks retry up to 3 times on failure (both local and sidecar)
- If a sidecar goes offline mid-task, the Scheduler detects via heartbeat timeout and re-dispatches:
  - If Thinker originally placed it on a sidecar for load reasons → retry locally
  - If Thinker placed it there for capability reasons → wait for device reconnect or pick another capable device
- If all retries fail, task is marked `Failed` and a notification is sent
- If an agent crashes, its tasks are reassigned to another agent of the same type
- If the Thinker can't reason about a request (insufficient context), it falls back to scheduling a single generic task locally
