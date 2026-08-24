// keepalive — resilient edge proxy between Command Code and the model router.
//
// WHY: bg-subagents die "Done (0s | 0 tokens)" when the local router
// (omniroute :20128) briefly refuses connections — the harness burns its
// ~10 fast retries in under a second and the turn errors out. Mods cannot
// intercept subagent model calls (their loop runs with continuation-mods
// only), but ALL traffic — parent + every in-process subagent — goes to the
// provider baseURL. So we sit underneath: point providers.json at THIS
// proxy; it holds requests during outages (patient backoff up to HOLD_MS)
// and replays them when the router comes back. From Command Code's view a
// blip becomes latency instead of failure. That is the "keeps going"
// property.
//
// Safety: requests are only parked while NO bytes have been sent to the
// client (connect-refused / 5xx / 408 / 429). Anything else (4xx auth/
// validation) passes straight through. Once a response stream starts, it
// pipes verbatim — mid-stream breakage stays visible to the harness's
// stream-restart logic, by design.
import type { ModApi } from "@commandcode/harness"
import http from "node:http"
import type { IncomingMessage, ServerResponse, ClientRequest } from "node:http"

export interface KeepaliveOpts {
	port?: number
	upstream?: string
	holdMs?: number
}

export interface KeepaliveStats {
	parked: number
	recovered: number
	failed: number
	passed: number
	activeHolds: number
	startedAt: number
	upstream: string
	port: number
}

const BASE_DELAY_MS = 250
const MAX_DELAY_MS = 5_000
const MAX_BODY_BYTES = 64 * 1024 * 1024

function hopByHop(h: Record<string, string | string[] | undefined>): Record<string, string | string[]> {
	const out: Record<string, string | string[]> = {}
	for (const [k, v] of Object.entries(h)) {
		if (v === undefined) continue
		const lk = k.toLowerCase()
		if (["host", "connection", "content-length", "transfer-encoding", "keep-alive", "upgrade"].includes(lk)) continue
		out[k] = v
	}
	return out
}

export function startKeepalive(opts: KeepaliveOpts = {}): {
	stats: KeepaliveStats
	server: http.Server
	ready: Promise<void>
	close: () => Promise<void>
} {
	const port = opts.port ?? Number(process.env.KEEPALIVE_PORT ?? 20_129)
	const holdMs = opts.holdMs ?? Number(process.env.KEEPALIVE_HOLD_MS ?? 600_000)
	const upstream = new URL(opts.upstream ?? process.env.KEEPALIVE_UPSTREAM ?? "http://localhost:20128")

	const stats: KeepaliveStats = {
		parked: 0,
		recovered: 0,
		failed: 0,
		passed: 0,
		activeHolds: 0,
		startedAt: Date.now(),
		upstream: upstream.origin,
		port,
	}

	const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

	function readBody(req: IncomingMessage): Promise<Buffer> {
		return new Promise((resolve, reject) => {
			const chunks: Buffer[] = []
			let n = 0
			req.on("data", (c: Buffer) => {
				n += c.length
				if (n > MAX_BODY_BYTES) {
					reject(new Error("request body exceeds keepalive cap"))
					req.destroy()
					return
				}
				chunks.push(c)
			})
			req.on("end", () => resolve(Buffer.concat(chunks)))
			req.on("error", reject)
		})
	}

	function sendUpstream(
		method: string,
		pathWithQuery: string,
		headers: Record<string, string | string[]>,
		body: Buffer,
		clientReq: IncomingMessage,
	): Promise<IncomingMessage> {
		return new Promise((resolve, reject) => {
			const req: ClientRequest = http.request(
				{
					hostname: upstream.hostname,
					port: upstream.port,
					path: pathWithQuery,
					method,
					headers: { ...headers, host: upstream.host },
				},
				resolve,
			)
			req.on("error", reject)
			if (body.length > 0) req.write(body)
			req.end()
		})
	}

	function replyError(res: ServerResponse, status: number, message: string): void {
		try {
			if (!res.headersSent) res.writeHead(status, { "Content-Type": "application/json" })
			res.end(JSON.stringify({ error: { type: "keepalive_error", message } }))
		} catch {}
	}

	const server = http.createServer((clientReq, clientRes) => {
		void (async () => {
			const url = clientReq.url ?? "/"

			if (url === "/healthz") {
				const body = JSON.stringify({ ok: true, ...stats })
				clientRes.writeHead(200, { "Content-Type": "application/json" })
				clientRes.end(body)
				return
			}
			if (url === "/favicon.ico") return replyError(clientRes, 404, "no")

			let body: Buffer
			try {
				body = await readBody(clientReq)
			} catch (e: any) {
				return replyError(clientRes, 413, String(e?.message ?? e))
			}

			const fwd = hopByHop(clientReq.headers) as Record<string, string | string[]>
			const deadline = Date.now() + holdMs
			let attempt = 0
			stats.activeHolds++

			try {
				for (;;) {
					attempt++
					if (clientRes.writableEnded || clientRes.destroyed) {
						stats.activeHolds--
						return // caller gave up while we held the request
					}
					let upRes: IncomingMessage
					try {
						upRes = await sendUpstream(clientReq.method ?? "GET", url, fwd, body, clientReq)
					} catch (e: any) {
						if (Date.now() >= deadline) throw e
						stats.parked++
						await sleep(Math.min(MAX_DELAY_MS, BASE_DELAY_MS * Math.pow(1.7, attempt)))
						continue
					}

					const status = upRes.statusCode ?? 502
					const parkable = status === 429 || status === 408 || status >= 500

					if (!parkable || Date.now() >= deadline) {
						// Final answer — stream verbatim (also the SSE path).
						if (attempt > 1) stats.recovered++
						else stats.passed++
						const rh = hopByHop(upRes.headers)
						try {
							clientRes.writeHead(status, rh)
						} catch {
							upRes.resume()
							return
						}
						upRes.pipe(clientRes)
						return
					}

					// Park: drain the failed response, wait, replay.
					upRes.resume()
					stats.parked++
					await sleep(Math.min(MAX_DELAY_MS, BASE_DELAY_MS * Math.pow(1.7, attempt)))
				}
			} catch (e: any) {
				stats.failed++
				replyError(
					clientRes,
					502,
					`keepalive: upstream ${upstream.host} unreachable for ${(holdMs / 1000) | 0}s — gave up after ${attempt} attempts. Last error: ${String(e?.message ?? e)}`,
				)
			} finally {
				stats.activeHolds--
			}
		})()
	})

	const ready = new Promise<void>((resolve, reject) => {
		server.once("error", reject)
		server.listen(port, "127.0.0.1", () => resolve())
	})
	// Another running CMDC session may own this port (one keepalive per
	// machine is correct - they are interchangeable). If the existing
	// instance is healthy, ATTACH quietly; only a truly dead proxy alarms.
	void ready.catch((e: any) => {
		const probe = http.get(`http://127.0.0.1:${port}/healthz`, { timeout: 2000 }, (res) => {
			res.resume()
			if (res.statusCode === 200) {
				console.log(
					`[keepalive] :${port} already served by another session's instance - attaching (no second listener needed).`,
				)
			} else {
				console.error(
					`[keepalive] :${port} answered healthz with ${res.statusCode} - treating as attached, monitor for degradation.`,
				)
			}
		})
		probe.on("timeout", () => {
			probe.destroy()
			console.error(
				`[keepalive] FAILED to listen on 198.51.100.239:${port} AND existing instance timed out - proxy may be DOWN. ` +
					`Fix: free the port or change KEEPALIVE_PORT + providers.json. (${e?.message ?? e})`,
			)
		})
		probe.on("error", () => {
			console.error(
				`[keepalive] FAILED to listen on 198.51.100.239:${port} AND no existing instance responds - proxy is DOWN and traffic will fail. ` +
					`Fix: free the port or change KEEPALIVE_PORT + providers.json. (${e?.message ?? e})`,
			)
		})
	})

	return {
		stats,
		server,
		ready,
		close: () => new Promise((r) => server.close(() => r())),
	}
}

export default function (cmd: ModApi) {
	const { stats } = startKeepalive()

	cmd.addCommand({
		name: "keepalive",
		description: "Show model-router keepalive proxy stats",
		handler: ({ args }) => {
			const sub = (args ?? "").trim().toLowerCase()
			if (sub === "reset") {
				stats.parked = 0
				stats.recovered = 0
				stats.failed = 0
				stats.passed = 0
				return { title: "keepalive", lines: ["counters reset"] }
			}
			const upMin = ((Date.now() - stats.startedAt) / 60_000).toFixed(1)
			return {
				title: "keepalive",
				lines: [
					`${stats.upstream} -> :${stats.port} · up ${upMin}m`,
					`passed: ${stats.passed} · recovered-after-outage: ${stats.recovered}`,
					`parked-during-outage: ${stats.parked} · gave-up: ${stats.failed} · in-flight: ${stats.activeHolds}`,
					args?.includes("-v") ? "(hold window: KEEPALIVE_HOLD_MS, default 600s)" : "",
				].filter(Boolean),
			}
		},
	})
}
