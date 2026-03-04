# API Layer

## Role

The single entry point for all external communication. Exposes REST for CRUD + dashboard, gRPC for high-perf internal calls, and WebSocket for real-time device sync and live updates.

## User Identification

Every request carries a user identity. Auth mechanism is TBD (token, session, etc.) but the API layer extracts a `UserId` from each request and passes it downstream. All user-scoped endpoints filter data through Memory's user isolation.

```
Authorization: Bearer <user-token>  →  extract UserId  →  pass to Core/Memory
```

Device endpoints (`/ws/device`, `GET /api/v1/devices`) are global — no user scoping.

## Transport Overview

```mermaid
graph TB
    subgraph Clients
        DASH["Dashboard"]
        CLI["CLI Tool"]
        DEVICES["Sidecar Devices"]
        EXT["External Tools"]
    end

    subgraph API["API Layer (Axum)"]
        REST["REST<br/>/api/v1/*"]
        GRPC["gRPC<br/>(Tonic)"]
        WS["WebSocket<br/>/ws/*"]
    end

    CORE["Core Orchestrator"]

    DASH -->|"HTTP + WS"| REST
    DASH -->|"WS"| WS
    CLI -->|"HTTP"| REST
    DEVICES -->|"WS"| WS
    EXT -->|"gRPC"| GRPC

    REST --> CORE
    GRPC --> CORE
    WS --> CORE
```

## REST Endpoints

### Users

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/users` | Create user |
| `GET` | `/api/v1/users` | List users |
| `GET` | `/api/v1/users/:id` | Get user detail |

### Tasks

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/tasks` | Create a task |
| `GET` | `/api/v1/tasks` | List tasks (filterable) |
| `GET` | `/api/v1/tasks/:id` | Get task detail |
| `PATCH` | `/api/v1/tasks/:id` | Update task |
| `DELETE` | `/api/v1/tasks/:id` | Cancel task |

### Projects

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/projects` | Create project |
| `GET` | `/api/v1/projects` | List projects |
| `GET` | `/api/v1/projects/:id` | Get project + subproject tree |
| `POST` | `/api/v1/projects/:id/subprojects` | Add subproject |

### Agents

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/agents` | List agents + status |
| `GET` | `/api/v1/agents/:id` | Agent detail |
| `POST` | `/api/v1/agents` | Register agent |

### Devices

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/devices` | List connected devices |
| `GET` | `/api/v1/devices/:id` | Device detail |

### Memory

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/memory/query` | Query memory (graph + vector) |
| `POST` | `/api/v1/memory/store` | Manually store a memory |

## WebSocket Channels

| Path | Direction | Purpose |
|------|-----------|---------|
| `/ws/device` | Bidirectional | Device registration, heartbeat, task push |
| `/ws/stream` | Server → Client | Live dashboard updates (task progress, agent activity) |

### Device WebSocket Messages

```mermaid
sequenceDiagram
    participant Device
    participant Server

    Device->>Server: {"type":"register", "device_id":"...", "capabilities":[...]}
    Server-->>Device: {"type":"ack", "status":"registered"}

    loop heartbeat
        Device->>Server: {"type":"ping"}
        Server-->>Device: {"type":"pong"}
    end

    Server->>Device: {"type":"task_push", "task":{...}}
    Device-->>Server: {"type":"task_result", "task_id":"...", "result":{...}}
```

### Dashboard Stream Messages

```mermaid
sequenceDiagram
    participant Dashboard
    participant Server

    Dashboard->>Server: connect /ws/stream
    Server-->>Dashboard: {"type":"snapshot", "tasks":[...], "agents":[...], "devices":[...]}

    loop on events
        Server-->>Dashboard: {"type":"task_update", "task_id":"...", "status":"running"}
        Server-->>Dashboard: {"type":"agent_update", "agent_id":"...", "status":"busy"}
        Server-->>Dashboard: {"type":"device_update", "device_id":"...", "status":"offline"}
    end
```

## gRPC Services

For internal / high-perf communication (e.g., CLI tool, future microservices).

```protobuf
service TaskService {
  rpc CreateTask(CreateTaskReq) returns (Task);
  rpc GetTask(GetTaskReq) returns (Task);
  rpc ListTasks(ListTasksReq) returns (TaskList);
  rpc StreamTaskUpdates(StreamReq) returns (stream TaskEvent);
}

service MemoryService {
  rpc Query(MemoryQuery) returns (MergedContext);
  rpc Store(MemoryEntry) returns (Ack);
}

service AgentService {
  rpc ListAgents(Empty) returns (AgentList);
  rpc GetAgent(GetAgentReq) returns (Agent);
}
```

## Request Flow (Full Sequence)

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant Core
    participant Memory as "Memory Service"
    participant Scheduler
    participant Agent
    participant LLM as "synapse-llm<br/>(via NeuroLink)"

    Client->>API: POST /api/v1/tasks (+ user token)
    API->>API: extract UserId from token
    API->>Core: TaskRequest (user:alice)

    Core->>Memory: POST /retrieve (user:alice, query)
    Note over Memory: LLM-navigated traversal<br/>+ vector search → PostgreSQL
    Memory-->>Core: MergedContext

    Core->>Scheduler: enqueue(task, context)
    Scheduler->>Scheduler: resolve deps, pick agent
    Scheduler->>Agent: push(task, context)
    Agent->>LLM: generator.generate(request)
    LLM-->>Agent: response

    Agent->>Memory: POST /store (user:alice, result)
    Note over Memory: path decision → PostgreSQL write
    Agent-->>Scheduler: Done(result)
    Scheduler-->>Core: TaskComplete

    Core-->>API: 200 OK (task_id)
    API-->>Client: {"task_id": "..."}

    Note over API,Client: Meanwhile, via WebSocket
    Core-->>API: TaskUpdate event
    API-->>Client: WS: {"type":"task_update", ...}
```
