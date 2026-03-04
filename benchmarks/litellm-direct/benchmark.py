#!/usr/bin/env python3
"""
LLM Benchmark for Cognito Memory Module Use Cases
Tests: Structured JSON output, Traversal reasoning, Summarization, Latency
Models: kimi-latest, glm-flash-experimental, glm-latest, open-fast
"""

import json
import time
import os
import sys
from openai import OpenAI

ENDPOINT = os.environ.get("LITELLM_ENDPOINT", "")

if not ENDPOINT:
    sys.exit("Error: LITELLM_ENDPOINT environment variable is required.")
API_KEY = os.environ.get("LITELLM_API_KEY", "")

if not API_KEY:
    sys.exit("Error: LITELLM_API_KEY environment variable is required. Set it or load from .env")

client = OpenAI(base_url=ENDPOINT, api_key=API_KEY)

MODELS = [
    "kimi-latest",             # hosted_vllm/kimi-k2-5-dev
    "glm-flash-experimental",  # hosted_vllm/zai-org/GLM-4.7-Flash
    "glm-latest",              # openai/zai-org/GLM-5-Dev
    "open-fast",               # openai/MiniMaxAI/MiniMax-M2.5
]

# --- Test Prompts ---

GRAPH_MAP = """{
  "root": {
    "children": ["personal", "work", "learning"],
    "summary": "Root node of the memory graph"
  },
  "personal": {
    "children": ["health", "hobbies", "relationships"],
    "summary": "Personal life information"
  },
  "work": {
    "children": ["projects", "meetings", "goals"],
    "summary": "Work-related information"
  },
  "learning": {
    "children": ["courses", "books", "skills"],
    "summary": "Learning and education"
  },
  "projects": {
    "children": ["cognito", "dashboard"],
    "summary": "Active work projects"
  },
  "cognito": {
    "children": [],
    "summary": "AI memory system project using knowledge graphs"
  }
}"""

# Test 1: Structured JSON - Path Decision
PATH_DECISION_PROMPT = f"""You are a memory graph router. Given a user input and a graph map, decide where to store the information.

Graph Map:
{GRAPH_MAP}

User Input: "I just finished reading 'Designing Data-Intensive Applications' by Martin Kleppmann. Great book on distributed systems."

Return ONLY valid JSON matching this exact schema (no markdown, no explanation):
{{
  "path": ["root", "...", "target_node"],
  "create_nodes": ["new_node_id"],
  "node_summary": "Brief summary for the new/updated node",
  "content_type": "fact|event|preference|goal",
  "tags": ["tag1", "tag2"]
}}"""

PATH_DECISION_SCHEMA = {
    "type": "object",
    "required": ["path", "create_nodes", "node_summary", "content_type", "tags"],
    "properties": {
        "path": {"type": "array", "items": {"type": "string"}},
        "create_nodes": {"type": "array", "items": {"type": "string"}},
        "node_summary": {"type": "string"},
        "content_type": {"type": "string", "enum": ["fact", "event", "preference", "goal"]},
        "tags": {"type": "array", "items": {"type": "string"}}
    }
}

# Test 2: Traversal Reasoning
TRAVERSAL_PROMPT = f"""You are a memory graph query planner. Given a user query and graph map, plan how to traverse the graph to find relevant information.

Graph Map:
{GRAPH_MAP}

User Query: "What have I been learning about for my work projects?"

Return ONLY valid JSON matching this exact schema (no markdown, no explanation):
{{
  "traversal_plan": [
    {{"node": "node_id", "action": "visit|expand|skip", "reason": "why"}}
  ],
  "expected_paths": [["root", "...", "target"]],
  "query_type": "recall|search|aggregate",
  "confidence": 0.0
}}"""

TRAVERSAL_SCHEMA = {
    "type": "object",
    "required": ["traversal_plan", "expected_paths", "query_type", "confidence"],
    "properties": {
        "traversal_plan": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["node", "action", "reason"],
                "properties": {
                    "node": {"type": "string"},
                    "action": {"type": "string", "enum": ["visit", "expand", "skip"]},
                    "reason": {"type": "string"}
                }
            }
        },
        "expected_paths": {"type": "array", "items": {"type": "array", "items": {"type": "string"}}},
        "query_type": {"type": "string", "enum": ["recall", "search", "aggregate"]},
        "confidence": {"type": "number", "minimum": 0, "maximum": 1}
    }
}

# Test 3: Summarization
SUMMARIZATION_PROMPT = """Summarize the following text into a concise node summary (1-2 sentences max, under 50 words). Return ONLY the summary text, no quotes, no labels.

Text: "During our sprint planning meeting on March 3rd, we discussed the architecture for the Cognito memory module. The team decided to use a knowledge graph approach with Neo4j as the backend. We'll implement a two-layer system: a fast cache layer using Redis for recent memories and the persistent graph layer for long-term storage. The LLM will be used for three key tasks: routing new information to the correct graph location, planning traversal paths for queries, and generating concise summaries of graph nodes. We estimated this would take about 3 sprints to implement, with the first sprint focusing on the graph schema and basic CRUD operations."
"""

# --- Validation ---

def validate_json_against_schema(data, schema):
    """Basic JSON schema validation (no external deps)."""
    errors = []
    if schema.get("type") == "object":
        if not isinstance(data, dict):
            return [f"Expected object, got {type(data).__name__}"]
        for req in schema.get("required", []):
            if req not in data:
                errors.append(f"Missing required field: {req}")
        for key, prop_schema in schema.get("properties", {}).items():
            if key in data:
                val = data[key]
                expected_type = prop_schema.get("type")
                if expected_type == "string" and not isinstance(val, str):
                    errors.append(f"Field '{key}': expected string, got {type(val).__name__}")
                elif expected_type == "number" and not isinstance(val, (int, float)):
                    errors.append(f"Field '{key}': expected number, got {type(val).__name__}")
                elif expected_type == "array" and not isinstance(val, list):
                    errors.append(f"Field '{key}': expected array, got {type(val).__name__}")
                elif expected_type == "object" and not isinstance(val, dict):
                    errors.append(f"Field '{key}': expected object, got {type(val).__name__}")
                # Check enum
                if "enum" in prop_schema and val not in prop_schema["enum"]:
                    errors.append(f"Field '{key}': value '{val}' not in enum {prop_schema['enum']}")
    return errors


def extract_json(text):
    """Try to extract JSON from text that might have markdown fences."""
    text = text.strip()
    # Remove markdown fences
    if text.startswith("```"):
        lines = text.split("\n")
        # Remove first and last lines if they are fences
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return json.loads(text)


def run_test(model, prompt, test_name, schema=None, num_runs=3):
    """Run a test prompt against a model multiple times."""
    results = []
    for i in range(num_runs):
        start = time.time()
        try:
            response = client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1,
                max_tokens=1024,
            )
            elapsed = time.time() - start
            content = response.choices[0].message.content.strip()
            token_usage = {
                "prompt_tokens": response.usage.prompt_tokens if response.usage else None,
                "completion_tokens": response.usage.completion_tokens if response.usage else None,
            }

            result = {
                "run": i + 1,
                "latency_s": round(elapsed, 2),
                "tokens": token_usage,
                "raw_output": content[:500],
                "error": None,
            }

            if schema:
                try:
                    parsed = extract_json(content)
                    validation_errors = validate_json_against_schema(parsed, schema)
                    result["json_valid"] = True
                    result["schema_valid"] = len(validation_errors) == 0
                    result["schema_errors"] = validation_errors
                    result["parsed_json"] = parsed
                except json.JSONDecodeError as e:
                    result["json_valid"] = False
                    result["schema_valid"] = False
                    result["schema_errors"] = [f"JSON parse error: {e}"]

            results.append(result)

        except Exception as e:
            elapsed = time.time() - start
            results.append({
                "run": i + 1,
                "latency_s": round(elapsed, 2),
                "error": str(e),
            })

    return results


def run_all_benchmarks():
    all_results = {}

    tests = [
        ("path_decision", PATH_DECISION_PROMPT, PATH_DECISION_SCHEMA),
        ("traversal_reasoning", TRAVERSAL_PROMPT, TRAVERSAL_SCHEMA),
        ("summarization", SUMMARIZATION_PROMPT, None),
    ]

    for model in MODELS:
        print(f"\n{'='*60}")
        print(f"MODEL: {model}")
        print(f"{'='*60}")
        all_results[model] = {}

        for test_name, prompt, schema in tests:
            print(f"\n  Test: {test_name} (3 runs)...")
            results = run_test(model, prompt, test_name, schema)
            all_results[model][test_name] = results

            for r in results:
                if r.get("error"):
                    print(f"    Run {r['run']}: ERROR - {r['error'][:100]}")
                elif schema:
                    print(f"    Run {r['run']}: {r['latency_s']}s | JSON valid: {r.get('json_valid')} | Schema valid: {r.get('schema_valid')}")
                    if r.get("schema_errors"):
                        for err in r["schema_errors"]:
                            print(f"      -> {err}")
                else:
                    print(f"    Run {r['run']}: {r['latency_s']}s | Output: {r['raw_output'][:120]}...")

    return all_results


def print_summary(all_results):
    print(f"\n\n{'='*80}")
    print("BENCHMARK SUMMARY")
    print(f"{'='*80}")

    for model, tests in all_results.items():
        print(f"\n--- {model} ---")
        for test_name, runs in tests.items():
            valid_runs = [r for r in runs if not r.get("error")]
            error_runs = [r for r in runs if r.get("error")]

            if not valid_runs:
                print(f"  {test_name}: ALL RUNS FAILED")
                for r in error_runs:
                    print(f"    Error: {r['error'][:100]}")
                continue

            avg_latency = sum(r["latency_s"] for r in valid_runs) / len(valid_runs)

            if test_name in ("path_decision", "traversal_reasoning"):
                json_valid_count = sum(1 for r in valid_runs if r.get("json_valid"))
                schema_valid_count = sum(1 for r in valid_runs if r.get("schema_valid"))
                print(f"  {test_name}: avg_latency={avg_latency:.2f}s | JSON valid: {json_valid_count}/{len(valid_runs)} | Schema valid: {schema_valid_count}/{len(valid_runs)} | errors: {len(error_runs)}")
            else:
                print(f"  {test_name}: avg_latency={avg_latency:.2f}s | errors: {len(error_runs)}")
                if valid_runs:
                    print(f"    Sample output: {valid_runs[0]['raw_output'][:150]}")


if __name__ == "__main__":
    print("Starting LLM Benchmarks for Cognito Memory Module")
    print(f"Endpoint: {ENDPOINT}")
    print(f"Models: {MODELS}")
    print(f"Time: {time.strftime('%Y-%m-%d %H:%M:%S')}")

    results = run_all_benchmarks()
    print_summary(results)

    # Save raw results
    output_path = "/tmp/synapse-llm-bench/results.json"
    # Convert results to serializable format (remove parsed_json for cleaner output)
    serializable = {}
    for model, tests in results.items():
        serializable[model] = {}
        for test_name, runs in tests.items():
            serializable[model][test_name] = []
            for r in runs:
                r_copy = dict(r)
                if "parsed_json" in r_copy:
                    r_copy["parsed_json"] = str(r_copy["parsed_json"])[:300]
                serializable[model][test_name].append(r_copy)

    with open(output_path, "w") as f:
        json.dump(serializable, f, indent=2)
    print(f"\nRaw results saved to {output_path}")
