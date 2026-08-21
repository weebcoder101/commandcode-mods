import type { ModApi } from "@commandcode/harness"
import * as fs from "node:fs"
import * as path from "node:path"

const ALWAYS = ["automated-learning", "pieces-ltm"]
const CORE_CHAIN = ["code-hardener", "lint-fixer"]

const SKILL_MAP: Array<{ re: RegExp; skills: string[] }> = [
  { re: /\b(api|endpoint|rest|route|sdk)\b/i, skills: ["api", "architecture"] },
  { re: /\b(architect|design|system|refactor|pattern|module)\b/i, skills: ["architecture", "planning"] },
  { re: /\b(bug|fix|error|crash|broken|debug|trace)\b/i, skills: ["debugging", "testing"] },
  { re: /\b(test|spec|coverage|e2e|unit)\b/i, skills: ["testing", "quality"] },
  { re: /\b(security|vuln|auth|xss|injection|secret)\b/i, skills: ["security", "code-hardener"] },
  { re: /\b(perf|optim|slow|latency|profile)\b/i, skills: ["performance"] },
  { re: /\b(quantum|qiskit|pennylane|qae|grover|qft)\b/i, skills: ["quantum", "quantum-smart"] },
  { re: /\b(python|pandas|numpy|ml|model|dataset)\b/i, skills: ["python", "data", "data-science"] },
  { re: /\b(react|frontend|css|tailwind|ui|component)\b/i, skills: ["frontend", "react"] },
  { re: /\b(docker|ci\/cd|deploy|k8s|infra|pipeline)\b/i, skills: ["devops"] },
  { re: /\b(git|commit|branch|merge|rebase|pr)\b/i, skills: ["git"] },
  { re: /\b(doc|readme|guide|changelog)\b/i, skills: ["documentation"] },
  { re: /\b(research|investigate|survey|arxiv|paper)\b/i, skills: ["research", "deep-research"] },
]

function classify(text: string): string[] {
  const t = text.toLowerCase()
  if (/^(hi|hello|hey|thanks|thank you)\b/.test(t.trim()) && t.length < 30) return []
  const found = new Set<string>(ALWAYS)
  for (const { re, skills } of SKILL_MAP) if (re.test(text)) skills.forEach(s => found.add(s))
  if (found.size > ALWAYS.length) CORE_CHAIN.forEach(s => found.add(s))
  if (/\b(plan|architect|complex|multi|decompose)\b/i.test(text)) found.add("planning")
  return [...found]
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
  let pending = new Set<string>()
  let lastUserText = ""
  let obligation = ""

  const buildObligation = (chain: string[]): string => {
    if (chain.length === 0) return ""
    return `<skill-chain-obligation>
You have a mandatory skill chain for this turn. You MUST load the following skills via the \`skill\` tool before any other tool call:

${chain.map(s => `- ${s}`).join("\n")}

Rules:
- Call \`skill\` for each skill in order (one per call, parallel allowed)
- Wait for [SKILLS LOADED] before proceeding to edit/write/shell
- Do not call edit_file/write_file/shell_command/grep before the chain is loaded
- After loading, the chain is cleared for this turn only
</skill-chain-obligation>`
  }

  cmd.hooks({
    transformInput: async ({ text }: any) => {
      lastUserText = text
      const chain = classify(text)
      pending = new Set(chain)
      obligation = buildObligation(chain)
      return undefined
    },
    appendSystemPrompt: async () => {
      if (pending.size === 0) return undefined
      return obligation
    },
    beforeToolCall: async ({ toolName, input }: any) => {
      if (pending.size === 0) return undefined
      if (toolName === "skill") return undefined
      const file = input?.file_path ?? input?.filePath ?? input?.path ?? ""
      const blocked = [...pending].join(", ")
      return {
        block: true,
        additionalContext: `<skill-loading-gap>\nYou have unloaded mandatory skills: ${blocked}\nCall \`skill\` for each before \`${toolName}\` (${file}). Pending: ${blocked}\n</skill-loading-gap>`,
      }
    },
  })

  cmd.addTool({
    schema: {
      name: "skill",
      description: "Load a skill's SKILL.md instructions. Call this for each skill in the mandatory chain before other tools.",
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
        const avail = fs.existsSync(path.join(cmd.cwd, ".commandcode", "skills"))
          ? fs.readdirSync(path.join(cmd.cwd, ".commandcode", "skills")).join(", ")
          : ""
        return { ok: false, error: `Skill '${name}' not found. Available: ${avail}` }
      }
      const md = fs.readFileSync(path.join(dir, "SKILL.md"), "utf8")
      pending.delete(name)
      if (pending.size === 0) obligation = ""
      const more = pending.size > 0 ? `\n\n[SKILLS LOADED: ${name}] — remaining: ${[...pending].join(", ")}` : `\n\n[SKILLS LOADED] — chain complete, you may now proceed with edit/write/shell.`
      return { ok: true, content: [{ type: "text", text: md + more }] }
    },
  })

  cmd.on("turn_start", () => {
    if (pending.size === 0) obligation = ""
  })
}
