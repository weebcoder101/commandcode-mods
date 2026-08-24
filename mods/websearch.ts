/// <reference path="../modapi.d.ts" />
// pieces-websearch — web search + full Pieces MCP bridge for Command Code.
//
// Why this exists: the harness built-in web_search/web_fetch pair ships
// shouldDefer:true behind the search_tools catalog and can loop forever
// ("schema advertised, invocation target missing"). This mod owns its OWN
// transport to the local Pieces MCP server (localhost:39302) and exposes
// distinct tool names so it can never be shadowed by a built-in
// (api.md:191 — "Built-in mods always win" a name collision).
//
// Design contract (from the 7-persona review):
//   - pending handlers registered BEFORE post (response-lost race)
//   - JSON-RPC errors and result.isError REJECT, never empty-success
//   - SSE close => connected=false => next call reconnects
//   - handshake timeout destroys the socket (no leak)
//   - one mcpTool() helper = one place for readOnly/error contract/timeout
import type { ModApi } from "@commandcode/harness"
import * as http from "node:http"

const MCP_BASE = process.env.PIECES_MCP_URL ?? "http://localhost:39302"
const SSE_PATH = "/model_context_protocol/2024-11-05/sse"
const HANDSHAKE_TIMEOUT_MS = 8_000
const TOOL_CALL_TIMEOUT_MS = 75_000

interface Pending {
	resolve: (v: string) => void
	reject: (e: Error) => void
}

export class McpClient {
	private msgUrl = ""
	private pending = new Map<number, Pending>()
	private reqId = 0
	private connected = false
	private connecting: Promise<void> | null = null
	private sseReq: http.ClientRequest | null = null
	private initPromise: Promise<void> | null = null

	connect(): Promise<void> {
		this.connecting ??= new Promise<void>((resolve, reject) => {
			const req = http.get(`${MCP_BASE}${SSE_PATH}`, { headers: { Accept: "text/event-stream" } }, res => {
				res.setEncoding("utf8")
				let evt = ""
				let dataLines: string[] = []
				let buf = ""
				res.on("data", chunk => {
					buf += chunk
					let idx: number
					while ((idx = buf.indexOf("\n")) !== -1) {
						const line = buf.slice(0, idx).replace(/\r$/, "")
						buf = buf.slice(idx + 1)
						if (line.startsWith("event:")) evt = line.slice(6).trim()
						else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim())
						else if (line === "" && evt) {
							const data = dataLines.join("\n")
							const wasEvt = evt
							evt = ""
							dataLines = []
							if (wasEvt === "endpoint" && !this.connected) {
								this.msgUrl = `${MCP_BASE}${data}`
								this.connected = true
								resolve()
							} else if (wasEvt === "message") {
								this.route(data)
							}
						}
					}
				})
				res.on("close", () => {
					if (!this.connected) return
					this.connected = false
					this.msgUrl = ""
					this.connecting = null
					for (const [, p] of this.pending) p.reject(new Error("Pieces SSE closed"))
					this.pending.clear()
				})
				res.on("error", reject)
			})
			this.sseReq = req
			req.on("error", reject)
			setTimeout(() => {
				if (!this.connected) {
					req.destroy()
					reject(new Error("Pieces SSE handshake timeout"))
				}
			}, HANDSHAKE_TIMEOUT_MS)
		}).catch(e => {
			this.connecting = null
			throw e
		})
		// Same poison-proofing as rpc(): a rejected connect() with no live
		// awaiter at that instant is still a process-fatal unhandledRejection.
		this.connecting.catch(() => {})
		return this.connecting
	}

	/** Pure frame handler — exported for tests. */
	static route(data: string, pending: Map<number, Pending>): void {
		let p: {
			id?: number
			error?: { code?: number | string; message?: string }
			result?: { isError?: boolean; content?: Array<{ type?: string; text?: string }> }
		}
		try {
			p = JSON.parse(data)
		} catch {
			return
		}
		if (p.id == null) return
		const entry = pending.get(p.id)
		if (!entry) return
		pending.delete(p.id)
		if (p.error) {
			entry.reject(new Error(`MCP ${p.error.code ?? "?"}: ${p.error.message ?? "rpc error"}`))
			return
		}
		if (p.result?.isError) {
			const texts = (p.result.content ?? [])
				.filter(c => c?.type === "text")
				.map(c => c.text ?? "")
				.join("\n")
			entry.reject(new Error(`MCP tool error: ${texts.slice(0, 300)}`))
			return
		}
		const texts = (p.result?.content ?? [])
			.filter(c => c?.type === "text")
			.map(c => c.text ?? "")
		// tools/list returns result.tools[] (no content) — render as a name list.
		const tools = (
			p.result as { tools?: Array<{ name?: string; description?: string }> } | undefined
		)?.tools
		if (Array.isArray(tools)) {
			entry.resolve(tools.map(t => `- ${t.name ?? "?"}: ${(t.description ?? "").slice(0, 160)}`).join("\n"))
			return
		}
		entry.resolve(texts.join("\n"))
	}

	private route(data: string): void {
		McpClient.route(data, this.pending)
	}

	private post(payload: unknown): Promise<number> {
		return new Promise((resolve, reject) => {
			const body = JSON.stringify(payload)
			let u: URL
			try {
				u = new URL(this.msgUrl)
			} catch {
				return reject(new Error("Pieces session URL not established"))
			}
			const req = http.request(
				{
					hostname: u.hostname,
					port: u.port,
					path: u.pathname + u.search,
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"Content-Length": Buffer.byteLength(body),
					},
					timeout: TOOL_CALL_TIMEOUT_MS,
				},
				res => {
					// Fast-fail non-2xx: waiting for an SSE reply that can never
					// arrive only burns the full 75s timeout before erroring.
					if ((res.statusCode ?? 500) >= 400) {
						res.resume()
						reject(new Error(`Pieces MCP POST failed: HTTP ${res.statusCode}`))
						return
					}
					resolve(res.statusCode ?? 0)
				},
			)
			req.on("error", reject)
			req.on("timeout", () => req.destroy(new Error("POST socket timeout")))
			req.write(body)
			req.end()
		})
	}

	private async rpc(method: string, params: Record<string, unknown>): Promise<string> {
		await this.connect()
		const id = ++this.reqId
		let timer: ReturnType<typeof setTimeout> | undefined
		// Register the pending handler BEFORE posting — a fast reply must find it.
		const done = new Promise<string>((resolve, reject) => {
			timer = setTimeout(() => {
				this.pending.delete(id)
				reject(new Error(`MCP ${method} timed out after ${TOOL_CALL_TIMEOUT_MS / 1000}s`))
			}, TOOL_CALL_TIMEOUT_MS)
			this.pending.set(id, {
				resolve: v => {
					clearTimeout(timer)
					resolve(v)
				},
				reject: e => {
					clearTimeout(timer)
					reject(e)
				},
			})
		})
		// Poison-proof `done` SYNCHRONOUSLY — before ANY await. A fast server
		// reply (isError / rpc error / SSE close) can reject `done` while this
		// function is still suspended in the POST below; with no handler
		// attached yet, that rejection is a process-fatal unhandledRejection
		// (crashed Command Code 2026-08-24). The no-op consumer marks it
		// handled; real callers still receive the original rejection.
		done.catch(() => {})
		try {
			await this.post({ jsonrpc: "2.0", id, method, params })
		} catch (e) {
			// Orphaned timer would otherwise fire 75s later and reject the
			// abandoned `done` — covered by the no-op catch, but clean it up.
			clearTimeout(timer)
			this.pending.delete(id)
			throw e
		}
		return done
	}

	async ensureConnected(): Promise<void> {
		await this.connect()
		// Single-flight init: two concurrent first-calls must not both run the
		// initialize sequence — the second `this.reqId = 1` would reset the id
		// counter under the first caller and produce DUPLICATE request ids
		// (cross-routed replies). Memoized like connect().
		this.initPromise ??= (async () => {
			await this.post({
				jsonrpc: "2.0",
				id: 0,
				method: "initialize",
				params: {
					protocolVersion: "2024-11-05",
					capabilities: {},
					clientInfo: { name: "cmdc-pieces-mod", version: "2.0" },
				},
			})
			await this.post({ jsonrpc: "2.0", method: "notifications/initialized" })
			this.reqId = 1
		})().catch(e => {
			this.initPromise = null
			throw e
		})
		this.initPromise.catch(() => {})
		return this.initPromise
	}

	async callTool(tool: string, args: Record<string, unknown>): Promise<string> {
		await this.ensureConnected()
		return this.rpc("tools/call", { name: tool, arguments: args })
	}

	async listTools(): Promise<string> {
		await this.ensureConnected()
		return this.rpc("tools/list", {})
	}

	dispose(): void {
		this.initPromise = null
		this.connected = false
		for (const [, p] of this.pending) p.reject(new Error("client disposed"))
		this.pending.clear()
		this.sseReq?.destroy()
	}
}

interface ToolSpec {
	name: string
	/** Name on the Pieces MCP server when it differs from the local tool name. */
	mcpName?: string
	description: string
	props: Record<string, unknown>
	required: string[]
	mapArgs: (input: Record<string, unknown>) => Record<string, unknown>
}

function mcpTool(cmd: ModApi, client: McpClient, spec: ToolSpec): void {
	const remote = spec.mcpName ?? spec.name
	cmd.addTool({
		schema: {
			name: spec.name,
			description: spec.description,
			input_schema: { type: "object", properties: spec.props, required: spec.required },
		},
		readOnly: true,
		run: async ({ input }: any) => {
			try {
				const text = await client.callTool(remote, spec.mapArgs(input ?? {}))
				return { ok: true, content: [{ type: "text", text }] }
			} catch (e: any) {
				return { ok: false, error: `${spec.name} failed: ${e?.message ?? e} (Pieces at ${MCP_BASE}?)` }
			}
		},
	})
}

// ─── Exa fallback provider (stateless HTTP MCP; keyless-capable) ──────
// Upstream contract: packages/opencode/src/tool/mcp-websearch.ts + websearch.ts
//   - endpoint https://mcp.exa.ai/mcp, tool name "web_search_exa"
//   - x-api-key header ONLY when EXA_API_KEY is set (keyless works, rate-limited)
//   - response may be raw JSON or SSE "data:" lines — parse both
const EXA_URL = "https://mcp.exa.ai/mcp"

async function exaSearch(query: string): Promise<string> {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
	}
	if (process.env.EXA_API_KEY) headers["x-api-key"] = process.env.EXA_API_KEY
	const res = await fetch(EXA_URL, {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
				name: "web_search_exa",
				arguments: { query, type: "auto", numResults: 8, livecrawl: "fallback" },
			},
		}),
	})
	const body = await res.text()
	const extract = (payload: string): string | undefined => {
		try {
			const p = JSON.parse(payload)
			if (p.error) throw new Error(`exa rpc ${p.error.code ?? "?"}: ${p.error.message ?? "error"}`)
			return p.result?.content?.find((c: { text?: string }) => c.text)?.text
		} catch (e) {
			if (e instanceof SyntaxError) return undefined
			throw e
		}
	}
	const trimmed = body.trim()
	const direct = trimmed.startsWith("{") ? extract(trimmed) : undefined
	if (direct) return direct
	for (const line of body.split("\n")) {
		if (!line.startsWith("data: ")) continue
		const data = extract(line.slice(6))
		if (data) return data
	}
	throw new Error("exa returned no content")
}

export default function (cmd: ModApi) {
	const client = new McpClient()
	cmd.on("session_shutdown", () => client.dispose())

	// Advertise thePieces path: the built-in web_search is deferred-catalog-only
	// and often never materializes as a callable. Point models at OUR tool.
	cmd.hooks({
		appendSystemPrompt: () =>
			`<search-tool-routing>For web searches, call the \`pieces_web_search\` tool directly (Pieces MCP, cited answers, Exa fallback). Do NOT use \`search_tools\`/\`tool_search\` to look up \`web_search\` — that catalog entry is deferred and may never become callable.</search-tool-routing>`,
	})

	// pieces_web_search gets a CUSTOM registration: provider chain Pieces → Exa.
	cmd.addTool({
		schema: {
			name: "pieces_web_search",
			description:
				"Searches the web. Primary: local Pieces MCP (Perplexity sonar, cited answers). Fallback: Exa. Use for current events, docs lookup, vendor limits — anything beyond training data.",
			input_schema: {
				type: "object",
				properties: {
					query: { type: "string", description: "The search query." },
					recency: { type: "string", description: "Optional recency window: day, week, month, year." },
				},
				required: ["query"],
			},
		},
		readOnly: true,
		run: async ({ input }: any) => {
			const query = String(input?.query ?? "")
			if (!query.trim()) return { ok: false, error: "query must not be empty" }
			const args: Record<string, unknown> = { query, search_mode: "web", return_citations: true }
			if (input.recency) args.search_recency = String(input.recency)
			const errors: string[] = []
			try {
				const text = await client.callTool("web_search", args)
				return { ok: true, content: [{ type: "text", text }] }
			} catch (e: any) {
				errors.push(`pieces: ${e?.message ?? e}`)
			}
			try {
				const text = await exaSearch(query)
				return { ok: true, content: [{ type: "text", text: `${text}\n\n[source: exa fallback]` }] }
			} catch (e: any) {
				errors.push(`exa: ${e?.message ?? e}`)
			}
			return { ok: false, error: `pieces_web_search failed — ${errors.join("; ")}` }
		},
	})

	mcpTool(cmd, client, {
		name: "ask_pieces_ltm",
		description:
			"Search Pieces Long-Term Memory for past work context: decisions, bugfixes, prior research. Query before repeating solved problems.",
		props: {
			question: { type: "string", description: "Natural-language LTM query." },
		},
		required: ["question"],
		mapArgs: input => ({ question: String(input.question ?? "") }),
	})

	// Facade over ALL remaining Pieces MCP tools (~69 total) at O(1) context cost.
	cmd.addTool({
		schema: {
			name: "pieces_mcp_list",
			description:
				"List every tool exposed by the local Pieces MCP server (names + descriptions). Run this once to discover what pieces_mcp_call can invoke.",
			input_schema: { type: "object", properties: {}, required: [] },
		},
		readOnly: true,
		run: async () => {
			try {
				const text = await client.listTools()
				return { ok: true, content: [{ type: "text", text }] }
			} catch (e: any) {
				return { ok: false, error: `pieces_mcp_list failed: ${e?.message ?? e}` }
			}
		},
	})

	// CUSTOM registration — pieces_mcp_call is a FACADE: its own name must NOT
	// be forwarded to the server. mcpTool() would send
	// tools/call {name:"pieces_mcp_call"} and the server rejects it with
	// "Unknown tool name" (isError → rejection). run() forwards the real
	// target from input.tool/input.args instead.
	cmd.addTool({
		schema: {
			name: "pieces_mcp_call",
			description:
				"Call ANY tool on the local Pieces MCP server by name. Discover names first via pieces_mcp_list.",
			input_schema: {
				type: "object",
				properties: {
					tool: { type: "string", description: "Exact MCP tool name." },
					args: { type: "object", description: "Tool arguments object.", additionalProperties: true },
				},
				required: ["tool"],
			},
		},
		readOnly: true,
		run: async ({ input }: any) => {
			const tool = String(input?.tool ?? "")
			const DEDICATED = ["pieces_mcp_call", "pieces_mcp_list", "pieces_web_search", "ask_pieces_ltm"]
			if (!tool.trim()) return { ok: false, error: "pieces_mcp_call: 'tool' must not be empty" }
			if (DEDICATED.includes(tool)) {
				return { ok: false, error: `Use the dedicated '${tool}' tool instead of pieces_mcp_call.` }
			}
			try {
				const args = (input?.args as Record<string, unknown> | undefined) ?? {}
				const text = await client.callTool(tool, args)
				return { ok: true, content: [{ type: "text", text }] }
			} catch (e: any) {
				return { ok: false, error: `pieces_mcp_call failed: ${e?.message ?? e}` }
			}
		},
	})
}
