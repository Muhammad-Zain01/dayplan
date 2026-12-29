import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { agentPrompt } from './agentPrompt'

describe('agentPrompt', () => {
  it('uses the address of the running server', () => {
    expect(agentPrompt('http://127.0.0.1:47632/mcp')).toContain('--scope user dayplan http://127.0.0.1:47632/mcp')
  })

  it('matches the text in the user guide', () => {
    const guide = readFileSync(join(import.meta.dirname, '../../AI_AGENT_GUIDE.md'), 'utf8').replaceAll('\r\n', '\n')
    expect(guide).toContain(`\`\`\`text\n${agentPrompt()}\`\`\``)
  })
})
