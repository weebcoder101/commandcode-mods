import type { ModApi } from "@commandcode/harness"

const ZEN_MODELS = [
  "opencode-zen/big-pickle",
  "opencode-zen/claude-fable-5",
  "opencode-zen/claude-opus-4-8",
  "opencode-zen/claude-opus-5",
  "opencode-zen/claude-sonnet-5",
  "opencode-zen/deepseek-v4-flash",
  "opencode-zen/deepseek-v4-flash-free",
  "opencode-zen/deepseek-v4-pro",
  "opencode-zen/gemini-3.5-flash-lite",
  "opencode-zen/gemini-3.6-flash",
  "opencode-zen/gemini-3.7-flash",
  "opencode-zen/glm-5.2",
  "opencode-zen/gpt-5.6-luna",
  "opencode-zen/gpt-5.6-sol",
  "opencode-zen/gpt-5.6-terra",
  "opencode-zen/grok-4.5",
  "opencode-zen/grok-4.6",
  "opencode-zen/grok-build-0.1",
  "opencode-zen/hy3-free",
  "opencode-zen/kimi-k2.5",
  "opencode-zen/kimi-k2.6",
  "opencode-zen/kimi-k2.7-code",
  "opencode-zen/kimi-k3",
  "opencode-zen/laguna-s-2.1-free",
  "opencode-zen/mimo-v2.5-free",
  "opencode-zen/minimax-m3",
  "opencode-zen/muse-spark-1.2",
  "opencode-zen/muse-spark-1.2-contributor-free",
  "opencode-zen/nemotron-3-ultra-free",
  "opencode-zen/nemotron-3.5-lightning-free",
]

export default function(cmd: ModApi) {
  cmd.addCommand({
    name: "zen",
    description: "Pick an Opencode Zen model (free: hy3, muse, mimo, deepseek...)",
    handler: async ({ ui }) => {
      const choice = await ui.select({
        title: "Opencode Zen — pick a model",
        options: ZEN_MODELS.map(id => ({
          label: id.replace("opencode-zen/","") + (id.includes("free") ? " (free)" : ""),
          value: id,
          description: id
        }))
      }) as unknown as string | undefined
      if (!choice) return { message: "cancelled" }
      cmd.setModel(choice as string)
      return { message: `→ ${choice} (next turn)` }
    }
  })

  cmd.addCommand({
    name: "models",
    description: "List all models — gateway + Zen (86)",
    handler: async () => {
      const list = ZEN_MODELS.join("\n")
      return { message: `Gateway 56 + Zen 30 = 86\n\nZen frees:\n${list}\n\nUse: /zen to pick, or --model opencode-zen/<id>` }
    }
  })
}
