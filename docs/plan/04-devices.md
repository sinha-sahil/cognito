# Device Registry

## Role

Tracks every machine on your network (main workstation, laptop, phone, tablet). Knows what each device can do, whether it's online, and its current load. The Thinker uses this information to decide where tasks should run.

## Device Model

```mermaid
graph TB
    subgraph Registry["Device Registry"]
        MAIN["workstation<br/>status: online<br/>caps: gpu, inference, display<br/>load: 2 tasks running"]
        LAPTOP["laptop<br/>status: online<br/>caps: cpu, display, input, agent<br/>load: idle"]
        PHONE["phone<br/>status: online<br/>caps: display, notify<br/>load: idle"]
        TABLET["tablet<br/>status: offline<br/>caps: display, input<br/>load: —"]
    end

    ORCH["Orchestrator"] -->|"WebSocket"| MAIN
    ORCH -->|"WebSocket"| LAPTOP
    ORCH -->|"WebSocket"| PHONE
    ORCH -->|"WebSocket"| TABLET
```

## Capability Tags

| Tag | Meaning |
|-----|---------|
| `gpu` | Has a GPU suitable for inference |
| `inference` | Can run local LLM models |
| `agent` | Can execute tasks autonomously (has a sidecar agent runtime) |
| `display` | Can show dashboard / notifications |
| `input` | Can accept user input |
| `notify` | Can receive push notifications |
| `cpu` | CPU-only compute |

## Device Roles

Not all devices are execution targets. The Thinker only dispatches work to devices tagged `agent`:

```mermaid
flowchart TD
    subgraph Execution["Can Execute Tasks"]
        MAIN["workstation<br/>gpu, inference, agent"]
        LAPTOP["laptop<br/>cpu, agent"]
    end

    subgraph DisplayOnly["Display / Notify Only"]
        PHONE["phone<br/>display, notify"]
        TABLET["tablet<br/>display, input"]
    end

    THINKER["Thinker"] -->|"dispatches tasks to"| Execution
    THINKER -->|"sends notifications to"| DisplayOnly
```

## Connection Lifecycle

```mermaid
sequenceDiagram
    participant Device
    participant WS as "WebSocket Server"
    participant Registry
    participant Memory
    participant Core

    Device->>WS: connect(/ws/device)
    WS->>Registry: register(device_id, capabilities)
    Registry->>Memory: register_device(NewDevice)
    Registry->>Memory: update_device_status(id, Online)
    Registry-->>Core: DeviceOnline event

    loop Every 5 seconds
        Device->>WS: ping (heartbeat + load report)
        WS->>Registry: update last_seen + load
        Registry->>Memory: update_device_heartbeat(id, DeviceLoad)
    end

    Note over WS,Registry: If 3 pings missed (15s)
    Registry->>Memory: update_device_status(id, Offline)
    Registry-->>Core: DeviceOffline event
    Core->>Core: Thinker re-plans tasks from offline device
```

## Device Registration Message

```json
{
  "type": "register",
  "device_id": "laptop-01",
  "name": "MacBook Pro",
  "capabilities": ["cpu", "display", "input", "agent"],
  "metadata": {
    "os": "macOS",
    "ip": "192.168.1.42",
    "ram_gb": 16,
    "agent_version": "0.1.0"
  }
}
```

## Heartbeat with Load Report

Sidecars report their current load on every heartbeat so the Thinker can make informed placement decisions:

```json
{
  "type": "ping",
  "running_tasks": 1,
  "available_models": ["<model-name>"],
  "memory_free_mb": 8200
}
```

## Sidecar Task Execution

Sidecars that have the `agent` capability can receive and execute tasks:

```mermaid
sequenceDiagram
    participant Scheduler
    participant WS as "WebSocket"
    participant Sidecar as "Sidecar (laptop)"

    Scheduler->>WS: push to device:laptop
    WS->>Sidecar: {"type":"task_push",<br/>"task_id":"...",<br/>"task_type":"code",<br/>"context":{...},<br/>"input":{...}}

    Note over Sidecar: Sidecar agent picks up task<br/>Runs against its local LLM<br/>or executes a command

    Sidecar-->>WS: {"type":"task_result",<br/>"task_id":"...",<br/>"status":"done",<br/>"result":{...}}
    WS-->>Scheduler: TaskResult

    alt task failed on sidecar
        Sidecar-->>WS: {"type":"task_result",<br/>"task_id":"...",<br/>"status":"failed",<br/>"error":"out of memory"}
        WS-->>Scheduler: TaskResult(failed)
        Scheduler->>Scheduler: retry locally or on another sidecar
    end
```

## Task Routing by Device

The Thinker uses device registry data to make placement decisions:

```mermaid
flowchart TD
    TASK["Task: run inference"]
    CHECK["Need GPU?"]
    GPU_DEVICES["Filter: devices with 'gpu' + 'agent' tags"]
    CPU_FALLBACK["Filter: devices with 'agent' tag"]
    LOAD["Sort by load<br/>(fewest running tasks first)"]
    ASSIGN["Assign to best device"]

    TASK --> CHECK
    CHECK -->|"yes"| GPU_DEVICES --> LOAD --> ASSIGN
    CHECK -->|"no"| CPU_FALLBACK --> LOAD
```

```mermaid
flowchart TD
    TASK2["Task: show notification"]
    NOTIFY["Filter: devices with 'notify' tag"]
    PICK["Pick: prefer phone > tablet > laptop"]
    SEND["Send via WebSocket"]

    TASK2 --> NOTIFY --> PICK --> SEND
```

## Data

The Device Registry does not own any schema or database connection. All persistence goes through `synapse-memory`. See [06-schemas.md](./06-schemas.md) for the canonical `device` table definition.
