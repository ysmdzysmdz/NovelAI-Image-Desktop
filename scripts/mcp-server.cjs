// stdout belongs exclusively to MCP. Diagnostics must go to stderr.
const fs = require('node:fs');
const path = require('node:path');
const entry = path.resolve(__dirname, '../dist-electron/electron/mcp/stdio.js');
if (!fs.existsSync(entry)) {
  console.error('Build the project with npm run build, then launch NovelAI Image Desktop before using MCP.');
  process.exitCode = 1;
} else {
  require(entry).runMcpStdio().catch(() => {
    console.error('Unable to start NovelAI Image Desktop MCP.');
    process.exitCode = 1;
  });
}
