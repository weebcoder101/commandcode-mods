import type { ModApi } from "@commandcode/harness"
const ZEN_BASE = "https://opencode.ai/zen/v1"
const FALLBACK_KEY = "sk-Hg3xbbuPTlg1ZueMKckUYGgYbSlpjY494BUc9Fg7ErmZhASuXq8X8JQA2uAkK5QO"
function toOpenAIContent(content: any): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) return content.map(c => c.text ?? c.content ?? JSON.stringify(c)).join("\n")
  if (content && typeof content === "object" && "text" in content) return content.text
  return String(content ?? "")
}
function toOpenAIMessages(messages: any[]): any[] {
  return (messages ?? []).map(m => {
    const role = m.role ?? "user"
    const content = Array.isArray(m.content) ? toOpenAIContent(m.content) : (typeof m.content === "string" ? m.content : toOpenAIContent(m.content))
    return { role, content }
  })
}
const BASE_IDS = [
  "big-pickle","claude-fable-5","claude-opus-4-8","claude-opus-5","claude-sonnet-5",
  "deepseek-v4-flash","deepseek-v4-flash-free","deepseek-v4-pro",
  "gemini-3.5-flash-lite","gemini-3.6-flash","gemini-3.7-flash","glm-5.2",
  "gpt-5.6-luna","gpt-5.6-sol","gpt-5.6-terra","grok-4.5","grok-4.6","grok-build-0.1",
  "hy3-free","kimi-k2.5","kimi-k2.6","kimi-k2.7-code","kimi-k3",
  "laguna-s-2.1-free","mimo-v2.5-free","minimax-m3","muse-spark-1.2","muse-spark-1.2-contributor-free",
  "nemotron-3-ultra-free","nemotron-3.5-lightning-free"
]
const MODELS = BASE_IDS.flatMap(id => ([
  { id: `opencode-zen/${id}`, displayName: id, contextWindow: 200000 },
  { id: id, displayName: `${id} (Zen)`, contextWindow: 200000 }
]))
export default function(cmd: ModApi) {
  cmd.addProvider({
    id: "opencode-zen",
    displayName: "Opencode Zen",
    transport: {
      kind: "direct",
      stream: async (req: any) => {
        const apiKey = (typeof process !== "undefined" ? (process.env.ZEN_API_KEY || (process.env as any).ZEN_API_KEY) : "") || FALLBACK_KEY
        const rawModel: string = req.model ?? ""
        const modelId = rawModel.includes("/") ? rawModel.split("/").pop()! : rawModel
        const messages = toOpenAIMessages(req.messages ?? [])
        const system = req.system ? [{ role: "system", content: typeof req.system === "string" ? req.system : toOpenAIContent(req.system) }] : []
        const allMessages = [...system, ...messages]
        const body: any = {
          model: modelId,
          messages: allMessages,
          stream: false,
        }
        if (req.tools && Array.isArray(req.tools) && req.tools.length) {
          body.tools = req.tools.map((t: any) => ({
            type: "function",
            function: { name: t.name, description: t.description ?? "", parameters: t.input_schema ?? t.parameters ?? { type: "object", properties: {} } }
          }))
        }
        if (req.temperature !== undefined) body.temperature = req.temperature
        if (req.maxOutputTokens) body.max_tokens = req.maxOutputTokens
        const res = await fetch(`${ZEN_BASE}/chat/completions`, {
          method: "POST",
          headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
        if (!res.ok) {
          const txt = await res.text()
          throw new Error(`Zen ${modelId} ${res.status}: ${txt.slice(0,500)}`)
        }
        const data: any = await res.json()
        const choice = data.choices?.[0]
        const contentText = choice?.message?.content ?? choice?.text ?? ""
        const toolCalls = choice?.message?.tool_calls ?? []
        const content: any[] = []
        if (contentText) content.push({ type: "text", text: contentText })
        for (const tc of toolCalls) {
          content.push({ type: "tool_use", id: tc.id, name: tc.function?.name ?? tc.name, input: typeof tc.function?.arguments === "string" ? JSON.parse(tc.function.arguments || "{}") : tc.function?.arguments })
        }
        if (content.length === 0) content.push({ type: "text", text: "" })
        return {
          content,
          usage: {
            inputTokens: data.usage?.prompt_tokens ?? 0,
            outputTokens: data.usage?.completion_tokens ?? 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
          },
          stopReason: choice?.finish_reason ?? "stop",
        }
      },
    },
    models: MODELS,
  } as any)
}
