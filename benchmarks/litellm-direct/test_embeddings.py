#!/usr/bin/env python3
"""
Embedding benchmark for gemini-embedding-001 via LiteLLM
Tests embedding generation for memory module use cases.
"""

import time
import json
import os
from openai import OpenAI

import sys
ENDPOINT = os.environ.get("LITELLM_ENDPOINT", "")
API_KEY = os.environ.get("LITELLM_API_KEY", "")

if not ENDPOINT:
    sys.exit("Error: LITELLM_ENDPOINT environment variable is required.")
if not API_KEY:
    sys.exit("Error: LITELLM_API_KEY environment variable is required.")

client = OpenAI(base_url=ENDPOINT, api_key=API_KEY)

EMBEDDING_MODEL = "gemini-embedding-001"

TEST_TEXTS = [
    # Short node summary
    "Sprint planning meeting discussed Cognito architecture using Neo4j knowledge graph",
    # User query
    "What books have I read about distributed systems?",
    # Longer content block
    "During our sprint planning meeting on March 3rd, we discussed the architecture for the Cognito memory module. The team decided to use a knowledge graph approach with Neo4j as the backend. We'll implement a two-layer system: a fast cache layer using Redis for recent memories and the persistent graph layer for long-term storage.",
    # Short tag/label
    "distributed-systems",
    # Another query for similarity comparison
    "Tell me about books I've finished reading recently",
]


def cosine_similarity(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a) ** 0.5
    norm_b = sum(x * x for x in b) ** 0.5
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


def test_embeddings():
    print(f"Testing embedding model: {EMBEDDING_MODEL}")
    print(f"Endpoint: {ENDPOINT}")
    print()

    # Test 1: Single embedding
    print("--- Test 1: Single embedding ---")
    start = time.time()
    try:
        response = client.embeddings.create(
            model=EMBEDDING_MODEL,
            input=TEST_TEXTS[0],
        )
        elapsed = time.time() - start
        emb = response.data[0].embedding
        print(f"  Latency: {elapsed:.2f}s")
        print(f"  Dimensions: {len(emb)}")
        print(f"  First 5 values: {emb[:5]}")
        print(f"  Model: {response.model}")
        print(f"  Usage: {response.usage}")
    except Exception as e:
        elapsed = time.time() - start
        print(f"  ERROR ({elapsed:.2f}s): {e}")
        return

    # Test 2: Batch embeddings
    print("\n--- Test 2: Batch embeddings (5 texts) ---")
    start = time.time()
    try:
        response = client.embeddings.create(
            model=EMBEDDING_MODEL,
            input=TEST_TEXTS,
        )
        elapsed = time.time() - start
        print(f"  Latency: {elapsed:.2f}s")
        print(f"  Embeddings returned: {len(response.data)}")
        print(f"  Dimensions: {len(response.data[0].embedding)}")

        embeddings = [d.embedding for d in response.data]

        # Test 3: Similarity analysis
        print("\n--- Test 3: Cosine similarity analysis ---")
        labels = [
            "node_summary",
            "query_books",
            "long_content",
            "short_tag",
            "query_reading",
        ]
        # Compute interesting pairs
        pairs = [
            (0, 2, "node_summary vs long_content (same topic)"),
            (1, 4, "query_books vs query_reading (similar queries)"),
            (1, 3, "query_books vs short_tag (related topic)"),
            (0, 3, "node_summary vs short_tag (different topic)"),
            (1, 0, "query_books vs node_summary (cross-type)"),
        ]
        for i, j, desc in pairs:
            sim = cosine_similarity(embeddings[i], embeddings[j])
            print(f"  {desc}: {sim:.4f}")

    except Exception as e:
        elapsed = time.time() - start
        print(f"  ERROR ({elapsed:.2f}s): {e}")


if __name__ == "__main__":
    test_embeddings()
