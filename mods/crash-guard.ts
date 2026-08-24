// crash-guard — process-level last-resort net for Command Code sessions.
//
// WHY: cli.mjs core has NO process-level EPIPE/uncaughtException handling
// (verified against packages/opencode/src — zero matches). A transport-class
// failure escaping any layer (2026-08-24 ×2: "MCP tool error" rejection via
// websearch bridge; "write EPIPE" from cli.mjs core mid-stream) is
// process-fatal and kills the whole session.
//
// CONTRACT:
//   - Transport-class failures (EPIPE/ECONNRESET/ECONNREFUSED/EPROTO/
//     socket hang up) are LOGGED and swallowed: the request layers above
//     already surface them as recoverable per-turn "Connection error"s
//     (observed twice on 2026-08-24 without session loss).
//   - Unknown exceptions/rejections are logged loudly (CRASH-GUARD tag,
//     full stack) but also NOT re-thrown: re-throwing from a mod handler
//     would just re-enter core's absent handler. The log line is the
//     audit trail.
import type { ModApi } from "@commandcode/harness"

const TRANSPORT_RE =
	/\bEPIPE\b|\bECONNRESET\b|\bECONNREFUSED\b|\bEPROTO\b|socket hang up|write after end/i

function classify(err: unknown): "transport" | "unknown" {
	const msg = err instanceof Error ? `${err.message}` : String(err)
	return TRANSPORT_RE.test(msg) ? "transport" : "unknown"
}

function log(kind: string, err: unknown): void {
	const cls = classify(err)
	const msg = err instanceof Error ? (err.stack ?? err.message) : String(err)
	const stamp = new Date().toISOString()
	process.stderr.write(
		`\n[crash-guard ${stamp}] absorbed ${kind} (${cls})${cls === "unknown" ? " [AUDIT: unexpected]" : ""}\n${msg}\n---\n`,
	)
}

export default function (cmd: ModApi): void {
	process.on("uncaughtException", err => log("uncaughtException", err))
	process.on("unhandledRejection", reason => log("unhandledRejection", reason))
	cmd.addCommand({
		name: "crash-guard",
		description: "Show crash-guard status",
		run: () =>
			`crash-guard active: absorbing transport-class uncaughtExceptions/unhandledRejections (EPIPE, ECONNRESET, ...). Unknowns are logged with [AUDIT] tag, never fatal.`,
	})
}
