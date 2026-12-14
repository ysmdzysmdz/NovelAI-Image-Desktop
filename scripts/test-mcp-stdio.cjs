// Actual SDK client -> stdio MCP -> protected loopback application bridge.
// No NovelAI requests or real user profile are involved.
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { startMcpControlServer } = require('../dist-electron/electron/mcp/control-server.js');
const { InspirationCatalog } = require('../dist-electron/electron/ipc/inspiration-catalog.js');
const { callMcpInspirationTool } = require('../dist-electron/electron/mcp/inspiration-tools.js');
const { mcpResult } = require('../dist-electron/src/shared/mcp.js');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const root = path.resolve(__dirname, '../.tmp');
  await fs.mkdir(root, { recursive: true });
  const directory = await fs.mkdtemp(path.join(root, 'mcp-stdio-'));
  const connectionFile = path.join(directory, 'connection.json');
  const calls = [];
  const catalog = new InspirationCatalog({
    artist: [], general: [], character: Array.from({ length: 9 }, (_, index) => ({
      tag: `hero_${index}`, fields: { tag: `hero_${index}`, looks: 'blue_hair', outfit: 'school_uniform' },
    })),
  });
  const app = await startMcpControlServer({ connectionFile, call: async (name, args) => {
    calls.push({ name, args });
    if (name === 'search_inspiration') return callMcpInspirationTool(args, catalog);
    return mcpResult({ ready: true, received: name, arguments: args });
  } });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [path.resolve(__dirname, 'mcp-server.cjs')],
    env: { ...process.env, NAI_DESKTOP_MCP_CONNECTION: connectionFile }, stderr: 'pipe',
  });
  const client = new Client({ name: 'novelai-mcp-smoke', version: '1.0.0' });
  let stderr = '';
  transport.stderr?.on('data', data => { stderr += data; });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 13);
    for (const tool of tools) assert.match(tool.description, /\p{Script=Han}/u, tool.name);
    const guide = tools.find(tool => tool.name === 'get_prompt_guide');
    assert.deepEqual(guide.inputSchema.required, ['topic']);
    assert.deepEqual(guide.inputSchema.properties.topic.enum, ['multi_character', 'model_full', 'model_medium', 'novelai_base', 'novelai_desktop_mcp_base']);
    assert.equal(guide.annotations.readOnlyHint, true);
    for (const args of [{}, { topic: '../package.json' }]) {
      const invalidGuide = await client.callTool({ name: 'get_prompt_guide', arguments: args });
      assert.equal(invalidGuide.isError, true);
    }
    const inspiration = tools.find(tool => tool.name === 'search_inspiration');
    assert.deepEqual(inspiration.inputSchema.properties.source.enum, ['artist', 'general', 'character']);
    assert.deepEqual(inspiration.inputSchema.required, ['source', 'query']);
    assert.equal(inspiration.inputSchema.properties.limit.type, 'integer');
    assert.deepEqual(inspiration.inputSchema.properties.limit.enum, [3, 8, 0]);
    assert.equal(inspiration.inputSchema.properties.limit.default, 3);
    assert.equal(inspiration.inputSchema.properties.advancedSearch.default, false);
    assert.equal(inspiration.inputSchema.properties.ignoreLooksAndOutfit.default, true);
    for (const name of ['set_parameters', 'quote_generation', 'enqueue_generation']) {
      const model = tools.find(tool => tool.name === name).inputSchema.properties.parameters.properties.model;
      assert.equal(model.type, 'string');
      assert(model.enum.includes('nai-diffusion-5-full-medium'));
      const characters = tools.find(tool => tool.name === name).inputSchema.properties.charCaptions;
      assert.equal(characters.type, 'array');
      assert.equal(characters.maxItems, 22);
      assert(characters.items.required.includes('prompt'));
      assert.match(characters.description, /get_prompt_guide.*multi_character/);
    }
    for (const name of ['list_presets', 'apply_preset']) {
      assert(!tools.some(tool => tool.name === name));
      const removed = await client.callTool({ name, arguments: {} });
      assert.equal(removed.isError, true);
    }
    assert.equal(calls.length, 0);
    assert(tools.some(tool => tool.name === 'enqueue_generation'));
    assert(tools.find(tool => tool.name === 'enqueue_generation').inputSchema.required.includes('requestId'));
    const state = await client.callTool({ name: 'get_state', arguments: {} });
    assert(!state.isError, JSON.stringify(state));
    assert.equal(state.structuredContent.ready, true);
    const submit = await client.callTool({ name: 'enqueue_generation', arguments: { requestId: 'smoke-1', count: 2 } });
    assert.equal(submit.structuredContent.received, 'enqueue_generation');
    assert.equal(calls.length, 2);
    const invalid = await client.callTool({ name: 'enqueue_generation', arguments: { count: 999 } });
    assert.equal(invalid.isError, true);
    assert.equal(calls.length, 2);
    const charCaptions = [{ prompt: 'red hair', useCoords: true, x: 0, y: 0.5 }, { prompt: 'blue hair' }];
    const characterCall = await client.callTool({ name: 'quote_generation', arguments: { charCaptions } });
    assert(!characterCall.isError, JSON.stringify(characterCall));
    assert.deepEqual(characterCall.structuredContent.arguments.charCaptions, charCaptions);
    const badCharacter = await client.callTool({ name: 'quote_generation', arguments: { charCaptions: [{ prompt: 'a', x: 2 }] } });
    assert.equal(badCharacter.isError, true);
    assert.equal(calls.length, 3);
    const searchArgs = { source: 'character', query: '(blue_hair|black_hair)+-glasses', advancedSearch: true, limit: 8 };
    const search = await client.callTool({ name: 'search_inspiration', arguments: searchArgs });
    assert(!search.isError, JSON.stringify(search));
    assert.deepEqual(search.structuredContent, { total: 9, entries: Array.from({ length: 8 }, (_, index) => ({
      tag: `hero_${index}`, fields: { tag: `hero_${index}` },
    })) });
    const allArgs = { ...searchArgs, limit: 0, ignoreLooksAndOutfit: false };
    const all = await client.callTool({ name: 'search_inspiration', arguments: allArgs });
    assert(!all.isError, JSON.stringify(all));
    assert.equal(all.structuredContent.entries.length, 9);
    assert.deepEqual(all.structuredContent.entries[8].fields, { tag: 'hero_8', looks: 'blue_hair', outfit: 'school_uniform' });
    const badSearch = await client.callTool({ name: 'search_inspiration', arguments: { source: 'all', query: ' ' } });
    assert.equal(badSearch.isError, true);
    assert.equal(calls.length, 5);
    const getJob = tools.find(tool => tool.name === 'get_job');
    assert.match(getJob.description, /整批任务/);
    assert.deepEqual(getJob.inputSchema.required, ['jobId']);
    assert.equal(getJob.inputSchema.properties.timeoutMs.maximum, 25000);
    const jobArgs = { jobId: 'smoke-job', timeoutMs: 25000 };
    const job = await client.callTool({ name: 'get_job', arguments: jobArgs });
    assert(!job.isError, JSON.stringify(job));
    assert.deepEqual(job.structuredContent.arguments, jobArgs);
    for (const timeoutMs of [-1, 0.5, 25001]) {
      const invalidWait = await client.callTool({ name: 'get_job', arguments: { ...jobArgs, timeoutMs } });
      assert.equal(invalidWait.isError, true);
    }
    assert.equal(calls.length, 6);
    await app.close();
    const disconnected = await client.callTool({ name: 'get_state', arguments: {} });
    assert.equal(disconnected.isError, true);
    assert.match(disconnected.content[0].text, /connection not found/i);
    assert.equal(stderr, '');
    console.log('PASS: MCP initialize, tools/list, tools/call, JSON/image-ready results, schema rejection and disconnected-app errors over real stdio.');
  } finally {
    await client.close();
    await app.close();
    const relative = path.relative(root, directory);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Unexpected MCP test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
