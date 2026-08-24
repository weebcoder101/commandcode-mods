import type { ModApi } from "@commandcode/harness"
import * as fs from "node:fs"
import * as path from "node:path"

// Advisory skills: recommended every turn, NEVER gate-blocking (token tax otherwise).
const ALWAYS = ["automated-learning", "pieces-ltm"]
// Appended to the gated chain when any domain skill fires.
const CORE_CHAIN = ["code-hardener", "lint-fixer"]
// DreamCode parity: gated chain skills are auto-loaded (content injected directly)
// up to this many per turn; remainder falls back to the mandatory tool path.
// ALWAYS advisory pair is NEVER auto-loaded (token tax).
const AUTO_LOAD = true
const AUTO_LOAD_MAX = 2

const SKILL_MAP: Array<{ re: RegExp; skills: string[] }> = [
  { re: /\b(api|endpoint|rest|route|sdk)\b/i, skills: ["api", "architecture"] },
  { re: /\b(architect|design|system|refactor|pattern|module)\b/i, skills: ["architecture", "planning"] },
  { re: /\b(bug|fix|error|crash|broken|debug|trace)\b/i, skills: ["debugging", "testing"] },
  { re: /\b(test|spec|coverage|e2e|unit)\b/i, skills: ["testing"] },
  { re: /\b(security|vuln|auth|xss|injection|secret)\b/i, skills: ["security", "code-hardener"] },
  { re: /\b(perf|optim|slow|latency|profile)\b/i, skills: ["performance"] },
  { re: /\b(quantum|qiskit|pennylane|qae|grover|qft)\b/i, skills: ["quantum", "quantum-smart"] },
  { re: /\b(python|pandas|numpy|ml|model|dataset)\b/i, skills: ["python", "data"] },
  { re: /\b(react|frontend|css|tailwind|ui|component)\b/i, skills: ["frontend"] },
  { re: /\b(docker|ci\/cd|deploy|k8s|infra|pipeline)\b/i, skills: ["devops"] },
  { re: /\b(git|commit|branch|merge|rebase|pr)\b/i, skills: ["git"] },
  { re: /\b(research|investigate|survey|arxiv|paper)\b/i, skills: ["research"] },
]

// Only mutating tools wait for the chain. Reads/research/MCP/skill-loading stay free —
// coercion on read-only work burned context all session (2026-08-22 audit).
const GATED_TOOLS = new Set(["edit_file", "write_file", "shell_command"])
// Both loaders count: the mod's `skill` and the harness-native `activate_skill`.
const LOADER_TOOLS = new Set(["skill", "activate_skill"])
const MAX_GATED = 4

function listAvailableSkills(cwd: string): Set<string> {
  const out = new Set<string>()
  const roots = [
    path.join(cwd, ".commandcode", "skills"),
    path.join(cwd, ".agents", "skills"),
    path.join(process.env.HOME ?? "", ".commandcode", "skills"),
    path.join(process.env.HOME ?? "", ".agents", "skills"),
  ]
  for (const r of roots) {
    try {
      if (!fs.existsSync(r)) continue
      for (const f of fs.readdirSync(r)) {
        const d = path.join(r, f)
        if (fs.statSync(d).isDirectory() && fs.existsSync(path.join(d, "SKILL.md"))) out.add(f)
      }
    } catch {}
  }
  return out
}

function findSkillDir(name: string, cwd: string): string | null {
  const candidates = [
    path.join(cwd, ".commandcode", "skills", name),
    path.join(cwd, ".agents", "skills", name),
    path.join(process.env.HOME ?? "", ".commandcode", "skills", name),
    path.join(process.env.HOME ?? "", ".agents", "skills", name),
  ]
  for (const p of candidates) if (fs.existsSync(path.join(p, "SKILL.md"))) return p
  return null
}

export default function (cmd: ModApi) {
  const AVAILABLE = listAvailableSkills(cmd.cwd)
  const existing = (ids: string[]) => ids.filter(s => AVAILABLE.has(s))
  const alwaysF = existing(ALWAYS)
  const coreChainF = existing(CORE_CHAIN)
  const skillMapF = SKILL_MAP.map(({ re, skills }) => ({ re, skills }))

  // classify lives INSIDE the closure — it references the filtered sets above.
  function classify(text: string): { gated: string[]; advisory: string[]; missing: string[] } {
    const t = text.toLowerCase()
    if (/^(hi|hello|hey|thanks|thank you)\b/.test(t.trim()) && t.length < 30) return { gated: [], advisory: [], missing: [] }
    const found = new Set<string>()
    const missing = new Set<string>()
    for (const { re, skills } of skillMapF) {
      if (!re.test(text)) continue
      for (const s of skills) (AVAILABLE.has(s) ? found : missing).add(s)
    }
    const capped = [...found].slice(0, Math.max(1, MAX_GATED - coreChainF.length))
    if (capped.length > 0) coreChainF.forEach(s => capped.push(s))
    if (/\b(plan|architect|complex|multi|decompose)\b/i.test(text) && AVAILABLE.has("planning") && capped.length < MAX_GATED) {
      capped.push("planning")
    }
    return { gated: [...new Set(capped)], advisory: alwaysF, missing: [...missing] }
  }

  let pending = new Set<string>()
  let pendingSetAt = 0
  let advisoryList: string[] = []
  // DreamCode parity state: degraded-chain transparency + auto-load buffer.
  let missingSkills: string[] = []
  let autoLoadBlock = ""
  // Seam guard: transformContext receives FULL history every internal cycle;
  // classify only when the newest user text is genuinely new.
  let lastClassifiedText = ""

  const buildObligation = (): string => {
    const parts: string[] = []
    // DreamCode parity: degraded-chain transparency — the model must KNOW a
    // mapped skill is absent, never silently inherit a shorter chain.
    for (const name of missingSkills) {
      parts.push(`<skill-missing name="${name}"/>`)
    }
    if (autoLoadBlock) {
      parts.push(`<skill-chain-auto-loaded>
The following chain skills are ALREADY loaded below (do not call the skill tool for them):
${autoLoadBlock}
</skill-chain-auto-loaded>`)
    }
    if (pending.size > 0) {
      const first = [...pending][0]
      parts.push(`<skill-chain-obligation>
Before using ${[...GATED_TOOLS].join(", ")} this turn, load these skills first:

${[...pending].map(s => `- ${s}`).join("\n")}

- Call \`activate_skill\` or \`skill\` with name="${first}" NOW to load the first missing skill
- Use \`activate_skill\` (native) or \`skill\` (mod) — both count; ONE successful load clears the chain
- Read-only tools (grep/glob/read/web_search/MCP) are NOT blocked
- Chain also clears fully at turn end — it can never leak into the next turn
</skill-chain-obligation>`)
    }
    if (advisoryList.length > 0) {
      parts.push(`<skill-recommendations>
Recommended this turn (advisory, not enforced): ${advisoryList.join(", ")}
</skill-recommendations>`)
    }
    return parts.join("\n\n")
  }

  const extractLastUserText = (msgs: any[]): string => {
    if (!Array.isArray(msgs)) return ""
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]
      if (m?.role !== "user") continue
      if (typeof m.content === "string") return m.content
      if (Array.isArray(m.content)) {
        const txt = m.content.filter((p: any) => p?.type === "text").map((p: any) => p.text ?? "").join(" ")
        if (txt.trim()) return txt
      }
    }
    return ""
  }

  cmd.hooks({
    // PROVEN SEAM (hook-probe 2026-08-24): transformContext is the only ModApi
    // hook that carries session messages. transformInput does NOT fire for
    // session turns (CLI-input only) — classification lives here.
    transformContext: async (e: any) => {
      // CONTRACT (crash forensics 2026-08-24): the hook's return value REPLACES
      // the messages array downstream. Returning undefined here IS the
      // "Cannot read properties of undefined (reading 'map')" crash.
      // Always return the array — modified or not.
      const msgs = e?.messages ?? []
      try {
        const text = extractLastUserText(msgs)
        if (!text.trim() || text === lastClassifiedText) return msgs
      lastClassifiedText = text
      const { gated, advisory, missing } = classify(text)
      missingSkills = missing
      advisoryList = advisory
      // Auto-load tier (DreamCode parity): inject SKILL.md content for the first
      // AUTO_LOAD_MAX gated skills; they leave `pending` so no gate wait remains.
      if (AUTO_LOAD && gated.length > 0) {
        const loadedNow: string[] = []
        for (const name of gated.slice(0, AUTO_LOAD_MAX)) {
          const dir = findSkillDir(name, cmd.cwd)
          if (!dir) { missingSkills.push(name); continue }
          try {
            const md = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")
            loadedNow.push(`<auto-loaded-skill name="${name}">\n${md}\n</auto-loaded-skill>`)
          } catch { missingSkills.push(name) }
        }
        pending = new Set(gated.slice(AUTO_LOAD_MAX))
        autoLoadBlock = loadedNow.join("\n\n")
      } else {
        pending = new Set(gated)
        autoLoadBlock = ""
      }
      pendingSetAt = Date.now()
        return msgs
      } catch (err: any) {
        return msgs
      }
    },
    appendSystemPrompt: async () => {
      if (pending.size === 0 && advisoryList.length === 0 && missingSkills.length === 0 && !autoLoadBlock) return undefined
      return buildObligation()
    },
    beforeToolCall: async ({ toolName, input }: any) => {
      if (pending.size === 0) return undefined
      if (!GATED_TOOLS.has(toolName)) return undefined
      // Stale-chain TTL: a pending gate older than 2 minutes expires silently.
      // Background subagents share this process (and thus module state); without
      // this, a chain from an abandoned turn could block their mutations forever.
      if (pendingSetAt > 0 && Date.now() - pendingSetAt > 120_000) {
        pending = new Set()
        pendingSetAt = 0
        return undefined
      }
      const blocked = [...pending].join(", ")
      return {
        block: true,
        additionalContext: `<skill-loading-gap>
Mutating tool \`${toolName}\` (${input?.file_path ?? input?.path ?? ""}) waits on unloaded skills: ${blocked}
Load them via \`activate_skill\` or \`skill\` first — or finish the turn with read-only work.
</skill-loading-gap>`,
      }
    },
    afterToolCall: async ({ toolName, result }: any) => {
      if (!LOADER_TOOLS.has(toolName)) return undefined
      if (result?.isError) return undefined
      // One successful load proves good-faith compliance → clear the whole chain.
      // (Per-name parsing of native results is brittle; deadlocks cost more than softness.)
      pending = new Set()
      return undefined
    },
  })

  cmd.addTool({
    schema: {
      name: "skill",
      description: "Load a skill's SKILL.md instructions. Native activate_skill is equivalent; both satisfy the skill-chain obligation.",
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Skill name (e.g. api, debugging, quantum-smart)" },
        },
        required: ["name"],
      },
    },
    run: async ({ input }: any) => {
      const name = String(input.name ?? "").trim()
      if (!name) return { ok: false, error: "skill name required" }
      const dir = findSkillDir(name, cmd.cwd)
      if (!dir) {
        pending.delete(name)
        const avail = [...AVAILABLE].sort().join(", ")
        return { ok: false, error: `Skill '${name}' not found — removed from mandatory chain (self-heal). Remaining pending: ${[...pending].join(", ") || "none"}. Available: ${avail}` }
      }
      const md = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")
      pending.delete(name)
      const more = pending.size > 0 ? `\n\n[SKILLS LOADED: ${name}] — remaining gated: ${[...pending].join(", ")}` : `\n\n[SKILLS LOADED] — chain complete, mutations unlocked.`
      return { ok: true, content: [{ type: "text", text: md + more }] }
    },
  })

  // Lifecycle (dream-gate lesson): turn_start fires on EVERY internal tool-result
  // cycle — clearing there would drop a pending chain mid-turn. run_start is the
  // true user-message boundary: chains die when the next user message arrives.
  cmd.on("run_start", () => {
    pending = new Set()
    pendingSetAt = 0
    advisoryList = []
    missingSkills = []
    autoLoadBlock = ""
    lastClassifiedText = ""
  })
}
