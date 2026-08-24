import type { ModApi } from "@commandcode/harness"
import * as fs from "node:fs"
import * as path from "node:path"

function listSkills(cwd: string): string[] {
  const dirs = [
    path.join(cwd, ".commandcode", "skills"),
    path.join(cwd, ".agents", "skills"),
    path.join(process.env.HOME ?? "", ".commandcode", "skills"),
    path.join(process.env.HOME ?? "", ".agents", "skills"),
  ]
  const out = new Set<string>()
  for (const d of dirs) if (fs.existsSync(d)) fs.readdirSync(d).forEach(f => { if (fs.statSync(path.join(d, f)).isDirectory()) out.add(f) })
  return [...out].sort()
}

export default function (cmd: ModApi) {
  cmd.hooks({
    appendSystemPrompt: () => {
      const skills = listSkills(cmd.cwd)
      if (skills.length === 0) return undefined
      return `<available-skills count="${skills.length}">
${skills.map(s => `- ${s}`).join("\n")}
Load via \`skill\` tool (dream-sensor) or native \`/skills\`. DreamCode harness: 69 skills ported, progressive disclosure.
</available-skills>`
    },
  })

  cmd.addTool({
    schema: {
      name: "skill_status",
      description: "List available skills and their load state (dreamcode harness helper).",
      input_schema: { type: "object", properties: {}, required: [] },
    },
    run: async () => {
      const skills = listSkills(cmd.cwd)
      const proj = fs.existsSync(path.join(cmd.cwd, ".commandcode", "skills")) ? fs.readdirSync(path.join(cmd.cwd, ".commandcode", "skills")).length : 0
      const user = fs.existsSync(path.join(process.env.HOME ?? "", ".commandcode", "skills")) ? fs.readdirSync(path.join(process.env.HOME ?? "", ".commandcode", "skills")).length : 0
      return {
        ok: true,
        content: [{ type: "text", text: `Skills: ${skills.length} total (${proj} project + ${user} user)\n${skills.join(", ")}\n\nLoad with: skill({name}) — e.g. skill({name:"api"})` }],
      }
    },
  })
}
