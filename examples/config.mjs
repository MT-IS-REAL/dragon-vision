// Print a local snippet. Never read or edit a client's configuration.
import {fileURLToPath} from 'node:url'
import {access} from 'node:fs/promises'
const [format='json',...rest]=process.argv.slice(2)
const server=fileURLToPath(new URL('../src/vision-mcp.mjs',import.meta.url))
await access(server)
const command=process.execPath
if (rest.length || !['json','toml'].includes(format)) {
  console.error('Usage: node examples/config.mjs [json|toml]')
  process.exitCode=2
} else if (format==='toml') {
  console.log(['[mcp_servers.dragon_vision]', 'command = '+JSON.stringify(command),
    'args = '+JSON.stringify([server])].join('\n'))
} else {
  console.log(JSON.stringify({mcpServers:{dragon_vision:{command,args:[server]}}},null,2))
}
