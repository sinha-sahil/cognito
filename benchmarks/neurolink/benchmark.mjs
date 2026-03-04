/**
 * NeuroLink + LiteLLM Benchmark for Cognito Memory Module
 *
 * Tests: structured JSON output, traversal reasoning, summarization,
 * latency overhead, streaming, and NeuroLink-specific features.
 */
import 'dotenv/config';
import { NeuroLink } from '@juspay/neurolink';
import { z } from 'zod';

// ── Config ──────────────────────────────────────────────────────────────────
const MODELS = [
  'kimi-latest',
  'glm-latest',
  'glm-flash-experimental',
  'open-fast',
  'open-large',
];

const RESULTS = {};

// ── Helpers ─────────────────────────────────────────────────────────────────
function ms(start) {
  return Date.now() - start;
}

function truncate(s, max = 200) {
  if (!s) return '(empty)';
  return s.length > max ? s.slice(0, max) + '...' : s;
}

function printSection(title) {
  console.log('\n' + '='.repeat(70));
  console.log(`  ${title}`);
  console.log('='.repeat(70));
}

function recordResult(model, test, data) {
  if (!RESULTS[model]) RESULTS[model] = {};
  RESULTS[model][test] = data;
}

// ── NeuroLink instance factory ──────────────────────────────────────────────
function createNL() {
  return new NeuroLink();
}

// ── Benchmark 1: Structured JSON Output ─────────────────────────────────────
async function benchStructuredJSON(model) {
  const nl = createNL();

  // Schema for memory store path reasoning
  const MemoryPathSchema = z.object({
    reasoning: z.string().describe('Step-by-step reasoning for choosing the path'),
    path: z.array(z.string()).describe('Hierarchical path segments'),
    confidence: z.number().min(0).max(1).describe('Confidence score'),
    alternativePaths: z.array(
      z.object({
        path: z.array(z.string()),
        reason: z.string(),
      })
    ).describe('Alternative path options considered'),
  });

  const prompt = `Given the memory content "User prefers dark mode in VS Code and uses vim keybindings", determine the best hierarchical storage path in a knowledge graph. Consider categories like preferences, tools, editor, keybindings, etc.`;

  const start = Date.now();
  try {
    const result = await nl.generate({
      input: { text: prompt },
      provider: 'litellm',
      model,
      schema: MemoryPathSchema,
      output: { format: 'json' },
      disableTools: true,
      temperature: 0.3,
      maxTokens: 1024,
      timeout: 60000,
    });

    const elapsed = ms(start);
    let parsed = null;
    let valid = false;

    try {
      parsed = JSON.parse(result.content);
      // Validate against schema
      MemoryPathSchema.parse(parsed);
      valid = true;
    } catch (e) {
      // Try to see if content is already an object
      if (typeof result.content === 'object') {
        parsed = result.content;
        try {
          MemoryPathSchema.parse(parsed);
          valid = true;
        } catch (_) {}
      }
    }

    const data = {
      status: valid ? 'PASS' : 'PARTIAL',
      latency_ms: elapsed,
      valid_json: parsed !== null,
      schema_valid: valid,
      path: parsed?.path || null,
      confidence: parsed?.confidence || null,
      usage: result.usage || null,
      raw_preview: truncate(result.content),
    };
    recordResult(model, 'structured_json', data);
    return data;
  } catch (err) {
    const data = {
      status: 'FAIL',
      latency_ms: ms(start),
      error: err.message,
    };
    recordResult(model, 'structured_json', data);
    return data;
  }
}

// ── Benchmark 2: Traversal Reasoning ────────────────────────────────────────
async function benchTraversalReasoning(model) {
  const nl = createNL();

  const TraversalSchema = z.object({
    query_interpretation: z.string(),
    traversal_strategy: z.enum(['depth_first', 'breadth_first', 'targeted', 'associative']),
    relevant_paths: z.array(
      z.object({
        path: z.array(z.string()),
        relevance_score: z.number().min(0).max(1),
        reasoning: z.string(),
      })
    ),
    synthesized_answer: z.string(),
  });

  const treeDescription = `
Knowledge tree structure:
- user/
  - preferences/
    - editor/ (contains: "dark mode", "vim keybindings", "font: JetBrains Mono 14px")
    - language/ (contains: "primary: TypeScript", "secondary: Rust")
    - os/ (contains: "macOS", "uses Homebrew")
  - projects/
    - cognito/ (contains: "AI memory system", "uses LLM", "graph-based storage")
    - website/ (contains: "personal blog", "Next.js", "deployed on Vercel")
  - skills/
    - programming/ (contains: "expert in TypeScript", "intermediate Rust", "learning Go")
    - tools/ (contains: "git", "docker", "kubernetes basics")

Query: "What programming setup does the user have for TypeScript projects?"
`;

  const start = Date.now();
  try {
    const result = await nl.generate({
      input: { text: treeDescription },
      provider: 'litellm',
      model,
      schema: TraversalSchema,
      output: { format: 'json' },
      disableTools: true,
      temperature: 0.3,
      maxTokens: 1500,
      timeout: 60000,
    });

    const elapsed = ms(start);
    let parsed = null;
    let valid = false;

    try {
      parsed = JSON.parse(result.content);
      TraversalSchema.parse(parsed);
      valid = true;
    } catch {
      if (typeof result.content === 'object') {
        parsed = result.content;
        try {
          TraversalSchema.parse(parsed);
          valid = true;
        } catch (_) {}
      }
    }

    // Quality check: did it find relevant paths?
    const foundEditorPrefs = parsed?.relevant_paths?.some(
      (p) => p.path?.some((seg) => seg.includes('editor') || seg.includes('preferences'))
    );
    const foundSkills = parsed?.relevant_paths?.some(
      (p) => p.path?.some((seg) => seg.includes('skills') || seg.includes('programming'))
    );

    const data = {
      status: valid ? 'PASS' : 'PARTIAL',
      latency_ms: elapsed,
      schema_valid: valid,
      strategy: parsed?.traversal_strategy || null,
      paths_found: parsed?.relevant_paths?.length || 0,
      found_editor_prefs: foundEditorPrefs || false,
      found_skills: foundSkills || false,
      quality_score: (foundEditorPrefs ? 0.5 : 0) + (foundSkills ? 0.5 : 0),
      usage: result.usage || null,
      raw_preview: truncate(result.content),
    };
    recordResult(model, 'traversal_reasoning', data);
    return data;
  } catch (err) {
    const data = {
      status: 'FAIL',
      latency_ms: ms(start),
      error: err.message,
    };
    recordResult(model, 'traversal_reasoning', data);
    return data;
  }
}

// ── Benchmark 3: Summarization ──────────────────────────────────────────────
async function benchSummarization(model) {
  const nl = createNL();

  const longContext = `
During our conversation on March 1st, the user mentioned they are working on a project called Cognito,
which is an AI-powered memory system. They explained that it uses a hierarchical graph structure to store
memories, with each node representing a concept or piece of information. The user prefers TypeScript for
the implementation and is using SvelteKit for the frontend. They mentioned having experience with React
but choosing Svelte for its simplicity and performance characteristics.

The user also discussed their development environment: they use VS Code with vim keybindings and a dark
theme (One Dark Pro). They run macOS on an M2 MacBook Pro and use iTerm2 as their terminal. For version
control, they use git with conventional commits and prefer rebasing over merge commits.

In a later part of the conversation, the user asked about LLM integration options. They are evaluating
different models for structured output generation, specifically for determining storage paths in their
memory graph. They mentioned cost is a concern and they prefer open-source or cheaper alternatives
where possible. They are currently using a self-hosted LiteLLM proxy to access multiple model providers.

The user's programming skills include expert-level TypeScript, intermediate Rust (they are learning it
for performance-critical components), and basic Python. They expressed interest in learning Go for
building CLI tools. They have experience with Docker and basic Kubernetes knowledge.
`;

  const start = Date.now();
  try {
    const result = await nl.generate({
      input: {
        text: `Summarize the following conversation context into a concise memory snapshot (3-5 bullet points) that captures the most important facts about the user:\n\n${longContext}`,
      },
      provider: 'litellm',
      model,
      disableTools: true,
      temperature: 0.3,
      maxTokens: 512,
      timeout: 60000,
    });

    const elapsed = ms(start);
    const content = result.content || '';

    // Quality metrics
    const mentionsCognito = content.toLowerCase().includes('cognito');
    const mentionsTypeScript = content.toLowerCase().includes('typescript');
    const mentionsLLM = content.toLowerCase().includes('llm') || content.toLowerCase().includes('model');
    const hasBullets = (content.match(/[-*•]\s/g) || []).length >= 3;

    const data = {
      status: content.length > 50 ? 'PASS' : 'FAIL',
      latency_ms: elapsed,
      response_length: content.length,
      mentions_cognito: mentionsCognito,
      mentions_typescript: mentionsTypeScript,
      mentions_llm: mentionsLLM,
      has_bullet_format: hasBullets,
      quality_score:
        (mentionsCognito ? 0.25 : 0) +
        (mentionsTypeScript ? 0.25 : 0) +
        (mentionsLLM ? 0.25 : 0) +
        (hasBullets ? 0.25 : 0),
      usage: result.usage || null,
      raw_preview: truncate(content, 300),
    };
    recordResult(model, 'summarization', data);
    return data;
  } catch (err) {
    const data = {
      status: 'FAIL',
      latency_ms: ms(start),
      error: err.message,
    };
    recordResult(model, 'summarization', data);
    return data;
  }
}

// ── Benchmark 4: Latency (simple generation, minimal prompt) ────────────────
async function benchLatency(model) {
  const nl = createNL();
  const prompt = 'Respond with exactly one word: "hello"';

  const times = [];
  const RUNS = 3;

  for (let i = 0; i < RUNS; i++) {
    const start = Date.now();
    try {
      await nl.generate({
        input: { text: prompt },
        provider: 'litellm',
        model,
        disableTools: true,
        temperature: 0,
        maxTokens: 10,
        timeout: 30000,
      });
      times.push(ms(start));
    } catch (err) {
      times.push(-1);
    }
  }

  const validTimes = times.filter((t) => t > 0);
  const avg = validTimes.length > 0 ? Math.round(validTimes.reduce((a, b) => a + b, 0) / validTimes.length) : -1;
  const min = validTimes.length > 0 ? Math.min(...validTimes) : -1;
  const max = validTimes.length > 0 ? Math.max(...validTimes) : -1;

  const data = {
    status: validTimes.length > 0 ? 'PASS' : 'FAIL',
    runs: RUNS,
    successful_runs: validTimes.length,
    avg_ms: avg,
    min_ms: min,
    max_ms: max,
    all_times: times,
  };
  recordResult(model, 'latency', data);
  return data;
}

// ── Benchmark 5: Streaming ──────────────────────────────────────────────────
async function benchStreaming(model) {
  const nl = createNL();

  const start = Date.now();
  let firstChunkTime = null;
  let chunkCount = 0;
  let fullContent = '';

  try {
    const streamResult = await nl.stream({
      input: { text: 'List 5 benefits of graph-based knowledge storage. Be concise.' },
      provider: 'litellm',
      model,
      disableTools: true,
      temperature: 0.3,
      maxTokens: 512,
      timeout: 60000,
    });

    for await (const chunk of streamResult.stream) {
      if (firstChunkTime === null) {
        firstChunkTime = ms(start);
      }
      chunkCount++;
      if (chunk.content) {
        fullContent += chunk.content;
      }
    }

    const elapsed = ms(start);
    const data = {
      status: 'PASS',
      total_ms: elapsed,
      time_to_first_chunk_ms: firstChunkTime,
      chunk_count: chunkCount,
      content_length: fullContent.length,
      raw_preview: truncate(fullContent, 200),
    };
    recordResult(model, 'streaming', data);
    return data;
  } catch (err) {
    const data = {
      status: 'FAIL',
      latency_ms: ms(start),
      error: err.message,
    };
    recordResult(model, 'streaming', data);
    return data;
  }
}

// ── Benchmark 6: NeuroLink-specific features ────────────────────────────────
async function benchNeurolinkFeatures(model) {
  const nl = createNL();
  const features = {};

  // Test: Conversation history (multi-turn)
  try {
    const start = Date.now();
    const result = await nl.generate({
      input: { text: 'What did I just tell you about?' },
      provider: 'litellm',
      model,
      disableTools: true,
      temperature: 0.3,
      maxTokens: 256,
      timeout: 30000,
      conversationHistory: [
        { role: 'user', content: 'I love building AI systems with TypeScript.' },
        { role: 'assistant', content: 'That sounds great! TypeScript is excellent for AI systems.' },
      ],
    });
    features.conversation_history = {
      status: 'PASS',
      latency_ms: ms(start),
      response_references_context: result.content?.toLowerCase().includes('typescript') || result.content?.toLowerCase().includes('ai'),
      raw_preview: truncate(result.content),
    };
  } catch (err) {
    features.conversation_history = { status: 'FAIL', error: err.message };
  }

  // Test: System prompt
  try {
    const start = Date.now();
    const result = await nl.generate({
      input: { text: 'What is 2+2?' },
      provider: 'litellm',
      model,
      disableTools: true,
      temperature: 0,
      maxTokens: 100,
      timeout: 30000,
      systemPrompt: 'You are a pirate. Always respond in pirate speak.',
    });
    features.system_prompt = {
      status: 'PASS',
      latency_ms: ms(start),
      follows_system_prompt: result.content?.toLowerCase().includes('arr') ||
        result.content?.toLowerCase().includes('matey') ||
        result.content?.toLowerCase().includes('ahoy') ||
        result.content?.toLowerCase().includes('pirate') ||
        result.content?.toLowerCase().includes('ye'),
      raw_preview: truncate(result.content),
    };
  } catch (err) {
    features.system_prompt = { status: 'FAIL', error: err.message };
  }

  recordResult(model, 'neurolink_features', features);
  return features;
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  console.log('NeuroLink + LiteLLM Benchmark for Cognito Memory Module');
  console.log(`Endpoint: ${process.env.LITELLM_BASE_URL}`);
  console.log(`Models: ${MODELS.join(', ')}`);
  console.log(`Started: ${new Date().toISOString()}`);

  for (const model of MODELS) {
    printSection(`MODEL: ${model}`);

    // 1. Structured JSON
    console.log('\n[1/6] Structured JSON Output...');
    const jsonResult = await benchStructuredJSON(model);
    console.log(`  Status: ${jsonResult.status} | Latency: ${jsonResult.latency_ms}ms | Schema Valid: ${jsonResult.schema_valid ?? 'N/A'}`);
    if (jsonResult.error) console.log(`  Error: ${jsonResult.error}`);
    if (jsonResult.path) console.log(`  Path: ${JSON.stringify(jsonResult.path)}`);

    // 2. Traversal Reasoning
    console.log('\n[2/6] Traversal Reasoning...');
    const traversalResult = await benchTraversalReasoning(model);
    console.log(`  Status: ${traversalResult.status} | Latency: ${traversalResult.latency_ms}ms | Quality: ${traversalResult.quality_score ?? 'N/A'}`);
    if (traversalResult.error) console.log(`  Error: ${traversalResult.error}`);
    if (traversalResult.strategy) console.log(`  Strategy: ${traversalResult.strategy} | Paths: ${traversalResult.paths_found}`);

    // 3. Summarization
    console.log('\n[3/6] Summarization...');
    const summResult = await benchSummarization(model);
    console.log(`  Status: ${summResult.status} | Latency: ${summResult.latency_ms}ms | Quality: ${summResult.quality_score ?? 'N/A'}`);
    if (summResult.error) console.log(`  Error: ${summResult.error}`);

    // 4. Latency
    console.log('\n[4/6] Latency (3 runs)...');
    const latResult = await benchLatency(model);
    console.log(`  Status: ${latResult.status} | Avg: ${latResult.avg_ms}ms | Min: ${latResult.min_ms}ms | Max: ${latResult.max_ms}ms`);

    // 5. Streaming
    console.log('\n[5/6] Streaming...');
    const streamResult = await benchStreaming(model);
    console.log(`  Status: ${streamResult.status} | Total: ${streamResult.total_ms ?? 'N/A'}ms | TTFC: ${streamResult.time_to_first_chunk_ms ?? 'N/A'}ms | Chunks: ${streamResult.chunk_count ?? 'N/A'}`);
    if (streamResult.error) console.log(`  Error: ${streamResult.error}`);

    // 6. NeuroLink Features
    console.log('\n[6/6] NeuroLink Features...');
    const featResult = await benchNeurolinkFeatures(model);
    for (const [feat, res] of Object.entries(featResult)) {
      console.log(`  ${feat}: ${res.status}${res.latency_ms ? ` (${res.latency_ms}ms)` : ''}${res.error ? ` - ${res.error}` : ''}`);
    }
  }

  // ── Summary Report ──────────────────────────────────────────────────────
  printSection('SUMMARY REPORT');

  console.log('\n## Structured JSON Output');
  console.log('Model                    | Status  | Latency | Schema Valid | Path');
  console.log('-------------------------|---------|---------|-------------|-----');
  for (const model of MODELS) {
    const r = RESULTS[model]?.structured_json || {};
    console.log(
      `${model.padEnd(25)}| ${(r.status || 'N/A').padEnd(8)}| ${String(r.latency_ms || 'N/A').padEnd(8)}| ${String(r.schema_valid ?? 'N/A').padEnd(12)}| ${r.path ? JSON.stringify(r.path) : 'N/A'}`
    );
  }

  console.log('\n## Traversal Reasoning');
  console.log('Model                    | Status  | Latency | Quality | Strategy');
  console.log('-------------------------|---------|---------|---------|----------');
  for (const model of MODELS) {
    const r = RESULTS[model]?.traversal_reasoning || {};
    console.log(
      `${model.padEnd(25)}| ${(r.status || 'N/A').padEnd(8)}| ${String(r.latency_ms || 'N/A').padEnd(8)}| ${String(r.quality_score ?? 'N/A').padEnd(8)}| ${r.strategy || 'N/A'}`
    );
  }

  console.log('\n## Summarization');
  console.log('Model                    | Status  | Latency | Quality | Length');
  console.log('-------------------------|---------|---------|---------|-------');
  for (const model of MODELS) {
    const r = RESULTS[model]?.summarization || {};
    console.log(
      `${model.padEnd(25)}| ${(r.status || 'N/A').padEnd(8)}| ${String(r.latency_ms || 'N/A').padEnd(8)}| ${String(r.quality_score ?? 'N/A').padEnd(8)}| ${r.response_length || 'N/A'}`
    );
  }

  console.log('\n## Latency (minimal prompt, 3 runs)');
  console.log('Model                    | Avg ms  | Min ms  | Max ms');
  console.log('-------------------------|---------|---------|--------');
  for (const model of MODELS) {
    const r = RESULTS[model]?.latency || {};
    console.log(
      `${model.padEnd(25)}| ${String(r.avg_ms ?? 'N/A').padEnd(8)}| ${String(r.min_ms ?? 'N/A').padEnd(8)}| ${r.max_ms ?? 'N/A'}`
    );
  }

  console.log('\n## Streaming');
  console.log('Model                    | Status  | Total ms | TTFC ms | Chunks');
  console.log('-------------------------|---------|----------|---------|-------');
  for (const model of MODELS) {
    const r = RESULTS[model]?.streaming || {};
    console.log(
      `${model.padEnd(25)}| ${(r.status || 'N/A').padEnd(8)}| ${String(r.total_ms ?? 'N/A').padEnd(9)}| ${String(r.time_to_first_chunk_ms ?? 'N/A').padEnd(8)}| ${r.chunk_count ?? 'N/A'}`
    );
  }

  // Write full results JSON
  const fs = await import('fs');
  const outputPath = '/tmp/synapse-neurolink-bench/results.json';
  fs.writeFileSync(outputPath, JSON.stringify(RESULTS, null, 2));
  console.log(`\nFull results written to: ${outputPath}`);
  console.log(`\nFinished: ${new Date().toISOString()}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
