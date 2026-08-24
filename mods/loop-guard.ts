// loop-guard — breaks deterministic tool-call loops (fixed-point repetition).
//
// Failure mode this guards against: a dangling sub-agent record sits in context,
// every new turn re-handles it identically (kill/wait/status on the same id),
// the tool returns byte-identical snapshots, nothing changes context, same
// action fires again — forever. Same context -> same action -> same context.
//
// Detection: rolling window of normalized call signatures.
//   - Block when the incoming call would be the 4th CONSECUTIVE identical call.
//     (Legit retry-after-fix has intervening different calls, so streak resets.)
//   - Block when the incoming call completes an X,Y,X,Y,X alternation (period-2).
//   - Streak state resets on turn_start? NO — these loops span turns. Window is
//     capped instead, and any DIFFERENT call naturally resets the streak.
import type { ModApi } from "@commandcode/harness"

const WINDOW = 8
const MAX_CONSECUTIVE = 3 // block the call AFTER this many identical in a row

// Keys that identify WHAT a call does; noisy keys (signals, options objects)
// are dropped so retries with cosmetic differences still count as repeats.
const SIG_KEYS: Record<string, string[]> = {
  agent_output: ["agent_id", "action"],
  kill_shell: ["taskId", "pid", "port"],
  shell_tasks: [],
  task_update: ["taskId", "status"],
  task_get: ["taskId"],
  task_list: [],
  todo_write: [],
  read_file: ["file_path", "offset", "limit"],
  glob: ["pattern", "path"],
  grep: ["pattern", "path", "output_mode"],
  // Deferred-tool schema loads: repeating one at all IS the loop signal,
  // so identity-only (empty keys = match on tool name alone).
  search_tools: [],
  tool_search: [],
  web_search: ["query"],
  web_fetch: ["url"],
}

function normalize(value: any): any {
  if (typeof value === "string") return value.replace(/\d+/g, "#")
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === "object") {
    const out: Record<string, any> = {}
    for (const k of Object.keys(value).sort()) out[k] = normalize(value[k])
    return out
  }
  return value ?? null
}

function signature(toolName: string, input: any): string {
  let payload: any = {}
  if (input && typeof input === "object") {
    const keys = SIG_KEYS[toolName]
    if (keys) {
      // Known tool: compare ONLY its identity keys verbatim (no digit
      // normalization — /tmp/f0.py vs /tmp/f3.py are genuinely different).
      for (const k of keys) if (input[k] !== undefined) payload[k] = input[k]
    } else {
      // Unknown tool: hash everything except volatile fields.
      const { signal, options, timeout, ...rest } = input
      payload = rest
    }
  }
  let s = toolName + "::" + JSON.stringify(payload)
  if (s.length > 160) s = s.slice(0, 160)
  return s
}

export default function (cmd: ModApi) {
  const recent: string[] = []

  cmd.on("turn_start", () => {
    // Deliberately NOT cleared: the loops we target span turn boundaries.
    if (recent.length > WINDOW) recent.splice(0, recent.length - WINDOW)
  })

  cmd.hooks({
    beforeToolCall: async ({ toolName, input }: any) => {
      const sig = signature(toolName, input)

      // --- Rule 1: consecutive identical calls ---
      let streak = 0
      for (let i = recent.length - 1; i >= 0 && recent[i] === sig; i--) streak++
      if (streak >= MAX_CONSECUTIVE) {
        return {
          block: true,
          additionalContext:
            `[loop-guard] LOOP DETECTED: \`${toolName}\` with identical arguments has ` +
            `already been called ${streak} times in a row. The result will be the ` +
            `same byte-for-byte snapshot you already have — calling it again cannot ` +
            `produce new information. STOP. Do something structurally different: ` +
            `work on a different task, ask the user, or proceed without whatever ` +
            `this call was supposed to yield.` +
            (toolName === 'search_tools' || toolName === 'tool_search'
              ? ` If you had just loaded a deferred tool schema, your NEXT action MUST be a real \`${toolName}\` tool call — do NOT load schemas again.`
              : ``),
        }
      }

      // --- Rule 2: period-2 alternation (X,Y,X,Y,... incoming X) ---
      if (recent.length >= 4) {
        const [a, b, c, d] = recent.slice(-4)
        if (a === c && b === d && a !== b && sig === a) {
          return {
            block: true,
            additionalContext:
              `[loop-guard] ALTERNATION LOOP DETECTED: you are ping-ponging between ` +
              `two identical call pairs (${a.slice(0, 40)}… <-> ${b.slice(0, 40)}…). ` +
              `This cycle produces no new information. Break the pattern: change ` +
              `approach, skip the step, or escalate to the user.`,
          }
        }
      }

      recent.push(sig)
      if (recent.length > WINDOW * 2) recent.splice(0, recent.length - WINDOW)
      return undefined
    },
  })

  cmd.addCommand({
    name: "loopstats",
    description: "Show loop-guard's recent tool-signature window",
    handler: () => ({
      title: "loop-guard",
      lines: [
        `tracked: ${recent.length} recent call(s)`,
        ...recent.slice(-6).map((s, i) => `  [-${recent.slice(-6).length - i}] ${s}`),
      ],
    }),
  })
}
