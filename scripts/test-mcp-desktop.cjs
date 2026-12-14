// Real, offscreen Electron + real preload IPC + real SDK stdio client.
// The isolated profile contains no credentials. No image generation is invoked.
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

(async () => {
  const root = path.resolve(__dirname, '..');
  const temporaryRoot = path.join(root, '.tmp');
  await fs.mkdir(temporaryRoot, { recursive: true });
  const directory = await fs.mkdtemp(path.join(temporaryRoot, 'mcp-desktop-'));
  const profile = path.join(directory, 'profile');
  const connectionFile = path.join(profile, 'mcp-connection.json');
  const electronEnv = { ...process.env, NAI_UI_CAPTURE_USER_DATA: profile, NAI_UI_CAPTURE_PATH: path.join(directory, '01-generate.png') };
  delete electronEnv.ELECTRON_RUN_AS_NODE;
  delete electronEnv.VITE_DEV_SERVER_URL;
  delete electronEnv.NAI_DESKTOP_MCP_DISABLED;
  const packagedExecutable = process.argv[2];
  const child = spawn(packagedExecutable ?? require('electron'), packagedExecutable ? [] : ['.'], {
    cwd: root, env: electronEnv, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let diagnostics = '';
  child.stdout.on('data', data => { diagnostics += data; });
  child.stderr.on('data', data => { diagnostics += data; });
  const finished = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal })); });
  const client = new Client({ name: 'desktop-mcp-integration', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [path.join(root, 'scripts/mcp-server.cjs')],
      env: { ...process.env, NAI_DESKTOP_MCP_CONNECTION: connectionFile }, stderr: 'pipe',
    }));
    let state;
    const deadline = Date.now() + 25_000;
    while (Date.now() < deadline) {
      state = await client.callTool({ name: 'get_state', arguments: {} });
      if (state.structuredContent?.ready) break;
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(state?.structuredContent?.ready, true, JSON.stringify(state) + diagnostics.slice(-1200));
    assert.equal(state.structuredContent.account.hasToken, false);
    for (const [topic, file] of [
      ['multi_character', 'multi-character.md'],
      ['model_full', 'model-full.md'],
      ['model_medium', 'model-medium.md'],
      ['novelai_base', 'novelai-base.md'],
      ['novelai_desktop_mcp_base', 'novelai-desktop-mcp-base.md'],
    ]) {
      const guide = await client.callTool({ name: 'get_prompt_guide', arguments: { topic } });
      assert(!guide.isError, JSON.stringify(guide));
      const guideText = await fs.readFile(path.join(root, 'docs', file), 'utf8');
      assert.deepEqual(guide.content, [{ type: 'text', text: guideText }]);
    }
    const changed = await client.callTool({ name: 'set_parameters', arguments: { parameters: { model: 'nai-diffusion-4-5-full', positivePrompt: 'MCP desktop integration landscape', seed: 123, seedMode: 'fixed' }, batchCount: 2, charCaptions: [{ prompt: 'red hair', negativePrompt: 'hat', useCoords: true, x: 0, y: 0.5 }, { prompt: 'blue hair' }] } });
    assert(!changed.isError, JSON.stringify(changed));
    const live = await client.callTool({ name: 'get_state', arguments: {} });
    assert.equal(live.structuredContent.parameters.positivePrompt, 'MCP desktop integration landscape');
    assert.equal(live.structuredContent.parameters.seed, 123);
    assert.equal(live.structuredContent.batchCount, 2);
    assert.equal(live.structuredContent.isGenerating, false);
    assert.deepEqual(live.structuredContent.charCaptions, [
      { prompt: 'red hair', negativePrompt: 'hat', useCoords: true, x: 0, y: 0.5 },
      { prompt: 'blue hair', negativePrompt: '', useCoords: false, x: 0.5, y: 0.5 },
    ]);
    assert.equal(live.structuredContent.maxCharacterPrompts, 6);
    const cleared = await client.callTool({ name: 'set_parameters', arguments: { parameters: {}, charCaptions: [] } });
    assert(!cleared.isError, JSON.stringify(cleared));
    const empty = await client.callTool({ name: 'get_state', arguments: {} });
    assert.deepEqual(empty.structuredContent.charCaptions, []);
    const outputs = await client.callTool({ name: 'list_outputs', arguments: {} });
    assert.equal(outputs.structuredContent.total, 0);
    let exitTimer;
    let exit;
    try {
      exit = await Promise.race([finished, new Promise((_, reject) => { exitTimer = setTimeout(() => reject(new Error('Electron capture did not exit.')), 20_000); })]);
    } finally { clearTimeout(exitTimer); }
    assert.equal(exit.code, 0, diagnostics.slice(-1200));
    console.log('PASS: Electron startup, bundled prompt guide, preload/main-frame IPC authorization, live parameter synchronization, output listing and clean shutdown using an isolated profile; no paid image requests.');
  } finally {
    await client.close();
    if (child.exitCode === null && !child.killed) { child.kill(); await finished; }
    const relative = path.relative(temporaryRoot, directory);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Unexpected desktop test directory.');
    // Electron background processes may release their profile files slightly later.
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
