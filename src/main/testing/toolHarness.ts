import type { McpServer } from '@modelcontextprotocol/server'
import type * as z from 'zod/v4'

export interface RegisteredTool {
  config: { description: string; inputSchema: z.ZodType; outputSchema: z.ZodType; annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean } }
  handler: (input: Record<string, unknown>) => Promise<{ structuredContent: Record<string, unknown>; content: Array<{ type: string; text: string }> }>
}

export function registerTools(tools: { register(server: McpServer): void }): Map<string, RegisteredTool> {
  const registered = new Map<string, RegisteredTool>()
  tools.register({
    registerTool: (name: string, config: RegisteredTool['config'], handler: RegisteredTool['handler']): void => { registered.set(name, { config, handler }) },
  } as unknown as McpServer)
  return registered
}
