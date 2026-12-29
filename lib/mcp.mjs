// The Model Context Protocol, by hand: one JSON-RPC message in, one out.
// Stateless ("Streamable HTTP" with plain JSON answers), which is all a
// Lambda needs and all Claude's connector asks of a tools-only server.

export const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const error = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })
const result = (id, value) => ({ jsonrpc: '2.0', id, result: value })

/** What a tool's answer looks like on the wire: the JSON as text. */
export const toolText = (value) => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }]
})

/**
 * Answers one message. `server` is { name, version, instructions, tools },
 * a tool being { name, description, inputSchema, readOnly, run(args) }.
 * Resolves to the reply, or null for a notification (nothing to say).
 */
export async function handleMessage(message, server) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return error(message?.id, -32600, 'Not a JSON-RPC 2.0 request')
  }
  const { id, method, params = {} } = message
  if (id === undefined || id === null) return null // a notification

  if (method === 'initialize') {
    const asked = params.protocolVersion
    return result(id, {
      protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: server.name, title: server.title, version: server.version },
      instructions: server.instructions
    })
  }
  if (method === 'ping') return result(id, {})
  if (method === 'tools/list') {
    return result(id, {
      tools: server.tools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema || { type: 'object', properties: {} },
        annotations: {
          title: tool.title,
          readOnlyHint: !!tool.readOnly,
          destructiveHint: false,
          idempotentHint: !!tool.readOnly,
          openWorldHint: false
        }
      }))
    })
  }
  if (method === 'tools/call') {
    const tool = server.tools.find((t) => t.name === params.name)
    if (!tool) return error(id, -32602, `Unknown tool: ${params.name}`)
    try {
      return result(id, toolText(await tool.run(params.arguments || {})))
    } catch (problem) {
      // A tool's own failure is an answer Claude can read and work around.
      console.error(`tool ${tool.name} failed:`, problem?.stack || problem)
      return result(id, { ...toolText(`Error: ${problem?.message || problem}`), isError: true })
    }
  }
  if (method === 'resources/list') return result(id, { resources: [] })
  if (method === 'prompts/list') return result(id, { prompts: [] })
  return error(id, -32601, `Method not found: ${method}`)
}

/** A batch (an array) or a single message; null when there is nothing to send back. */
export async function handleBody(body, server) {
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleMessage(m, server)))).filter(Boolean)
    return replies.length ? replies : null
  }
  return handleMessage(body, server)
}
