// cmdc-bash-ip — Command Code mod mirroring prime-agent's native tool discipline:
//   * `bash`  : real shell tool (cmd.exec) for anything shell-shaped.
//   * `ipy`   : persistent IPython kernel cell (same driver as ipython-kernel mod).
//   * guard   : builtin `shell_command` survives ONLY for grep/rg/ls inspection;
//               everything else must go through `bash` or inside an `ipy` cell.
// System-prompt policy tells the model which lane to use; the guard enforces it.
import {spawn, type ChildProcess} from "node:child_process";
import {join} from "node:path";
import {homedir} from "node:os";
import type {ModApi} from "@commandcode/harness";

const DRIVER = join(homedir(), ".commandcode", "mods", "kernel_driver.py");
const PYTHON = "/home/ronya/.prime/agent/kernel-venv/bin/python"; // venv: jupyter_client + numpy/pandas/scipy
const DEFAULT_TIMEOUT_MS = 300_000;

let proc: ChildProcess | null = null;
let booting: Promise<void> | null = null;
let callSeq: Promise<unknown> = Promise.resolve();
let nextId = 1;

function ensureDriver(): Promise<void> {
	if (proc && proc.stdin && proc.stdout && !proc.killed) return Promise.resolve();
	if (booting) return booting;
	booting = new Promise<void>((resolve, reject) => {
		const p = spawn(PYTHON, [DRIVER], {stdio: ["pipe", "pipe", "pipe"]});
		let err = "";
		p.stderr.on("data", d => (err += d.toString()));
		p.once("error", reject);
		setImmediate(() => {
			if (!p.pid) return reject(new Error(`driver failed to start: ${err}`));
			proc = p;
			p.on("exit", () => {
				proc = null;
				booting = null;
			});
			resolve();
		});
	});
	return booting;
}

function request(code: string, timeoutMs: number): Promise<{ok: boolean; text: string}> {
	return new Promise((resolve, reject) => {
		const p = proc;
		if (!p || !p.stdin || !p.stdout) return reject(new Error("driver not running"));
		const id = `cell-${nextId++}`;
		let lineBuf = "";
		const onData = (buf: Buffer) => {
			lineBuf += buf.toString();
			for (;;) {
				const nl = lineBuf.indexOf("\n");
				if (nl < 0) break;
				const line = lineBuf.slice(0, nl);
				lineBuf = lineBuf.slice(nl + 1);
				if (!line.trim()) continue;
				let msg: any;
				try {
					msg = JSON.parse(line);
				} catch {
					continue;
				}
				if (msg.id !== id) continue;
				p.stdout.off("data", onData);
				resolve({ok: Boolean(msg.ok), text: String(msg.text ?? "")});
			}
		};
		p.stdout.on("data", onData);
		p.once("exit", () => {
			p.stdout.off("data", onData);
			reject(new Error("driver exited while cell pending"));
		});
		p.stdin.write(JSON.stringify({id, code, timeout_ms: timeoutMs}) + "\n", err_ => {
			if (err_) {
				p.stdout.off("data", onData);
				reject(err_);
			}
		});
	});
}

export default function (cmd: ModApi): void {
	cmd.addTool({
		schema: {
			name: "bash",
			description:
				"Run a shell command (git, npm, make, curl-style CLIs, pipes, redirects). " +
				"For file inspection prefer plain grep/rg/ls via shell_command; for Python " +
				"analysis or persistent state use `ipy`. Returns stdout/stderr and exit code.",
			input_schema: {
				type: "object",
				properties: {
					command: {type: "string", description: "Shell command line."},
					timeout_ms: {type: "number", description: "Kill the process after this many ms (default 120000)."},
				},
				required: ["command"],
			},
		},
		run: async ({input}) => {
			const command = String((input as Record<string, unknown>)?.command ?? "");
			const timeoutMs = typeof input.timeout_ms === "number" ? input.timeout_ms : 120_000;
			if (!command.trim()) return {ok: false, error: "bash: empty command"};
			try {
				const res = await cmd.exec({command: "/bin/bash", args: ["-lc", command]});
				const tail = (s: string) => (s.length > 8000 ? s.slice(-8000) : s);
				const parts: Array<{type: "text"; text: string}> = [];
				if (res.stdout.trim()) parts.push({type: "text", text: tail(res.stdout)});
				if (res.stderr.trim()) parts.push({type: "text", text: `[stderr]\n${tail(res.stderr)}`});
				parts.push({type: "text", text: `[exit ${res.code}]`});
				return {ok: res.code === 0, content: parts, ...(res.code !== 0 ? {error: `exit code ${res.code}`} : {})};
			} catch (e) {
				return {ok: false, error: `bash: ${e instanceof Error ? e.message : String(e)}`};
			}
		},
	});

	cmd.addTool({
		schema: {
			name: "ipy",
			description:
				"Execute Python in a PERSISTENT IPython kernel. State (variables, imports, " +
				"dataframes, trained models) persists across calls for the whole session. " +
				"Use for analysis, ML experiments, plotting, multi-step computation. Shell " +
				"escapes work inside cells: !git status, %pip install <pkg>, %run script.py.",
			input_schema: {
				type: "object",
				properties: {
					code: {type: "string", description: "Python source to execute."},
					timeout_ms: {
						type: "number",
						description: `Per-cell timeout in ms (default ${DEFAULT_TIMEOUT_MS}). On timeout the kernel is interrupted but stays alive.`,
					},
				},
				required: ["code"],
			},
		},
		run: async ({input}) => {
			const code = typeof input.code === "string" ? input.code : "";
			const timeoutMs = typeof input.timeout_ms === "number" ? input.timeout_ms : DEFAULT_TIMEOUT_MS;
			try {
				await ensureDriver();
				const result = await (callSeq = callSeq.then(
					() => request(code, timeoutMs),
					() => request(code, timeoutMs),
				));
				return {ok: result.ok, content: [{type: "text", text: result.text || "(no output)"}]};
			} catch (e) {
				proc = null;
				return {ok: false, error: `ipy: ${e instanceof Error ? e.message : String(e)}`};
			}
		},
	});

	cmd.hooks({
		appendSystemPrompt() {
			return [
				"# Tool discipline (bash/ipy lanes)",
				"- `ipy` (persistent IPython kernel) is the DEFAULT lane for data work, analysis,",
				"  ML, plotting, and anything multi-step — state persists across calls.",
				"- `bash` is the lane for real shell work: git, builds, package managers, servers,",
				"  pipes/redirects. One focused command per call.",
				"- `shell_command` is restricted to trivial inspection (grep/rg/ls). Anything else",
				"  issued there is BLOCKED — reroute it through `bash`, or run it inside an `ipy`",
				"  cell with !cmd / %pip install / %run.",
				"- File edits belong in `ipy` cells (pathlib/shutil/os) or dedicated editor tools,",
				"  NOT ad-hoc sed -i chains through bash.",
			].join("\n");
		},
		async beforeToolCall({toolName, input}) {
			if (toolName !== "shell_command") return undefined;
			const command = String((input as Record<string, unknown>)?.command ?? "");
			if (!command) return undefined;
			const segments = command.split(/[;|&\n]+/).map(s => s.trim()).filter(Boolean);
			const SHELL_OK = /^([A-Za-z_][A-Za-z0-9_]*=\S+\s+)*(grep|egrep|fgrep|rg|ls)(\s|$)/;
			if (segments.length === 0 || !segments.every(s => SHELL_OK.test(s))) {
				return {
					block: true,
					additionalContext: [
						"Blocked by cmdc-bash-ip: shell_command is ONLY for grep/rg/ls inspection.",
						"Reroute: real shell work -> `bash` tool; Python/stateful work -> `ipy` tool;",
						"in-cell escapes -> !git status, %pip install <pkg>, %run script.py.",
					].join(" "),
				};
			}
			return undefined;
		},
		async onSessionEnd() {
			const p = proc;
			proc = null;
			if (!p || !p.stdin) return;
			try {
				p.stdin.write(JSON.stringify({id: "shutdown"}) + "\n");
				setTimeout(() => {
					try {
						p.kill();
					} catch {}
				}, 2000);
			} catch {}
		},
	});
}
