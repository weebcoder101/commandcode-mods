import type { ModApi } from "@commandcode/harness"

// Dream Gate v5 - workflow integration + lazy AST-index correlate.
// (v4 lesson: cmd.exec shell-quotes EACH arg - a joined "--exclude-dir a
// --exclude-dir b" string arrives as ONE token and excludes NOTHING.)
//
// Flow the model is taught (system prompt) and enforced (hook):
//   1. CORRELATE  - call the `correlate` tool on target files; it maps
//                   importers, referencers and affected tests as a tree.
//   2. PLAN       - write ONE structured plan covering the WHOLE batch
//                   (up to 5 edits): ## Approach / ## Correlations /
//                   ## Verification. Cite what correlate showed.
//   3. BATCH EDIT - issue all edit calls in the SAME message. The plan
//                   arms a batch allowance: every file the plan names
//                   passes for the remainder of this round.
// Bare/unplanned edits are blocked ONCE with a scaffold. Plans live for
// the current round only - no grandfathering (v3.1 lesson).

const MUTATING = new Set([
  "edit",
  "write",
  "apply_patch",
  "patch",
  "edit_file",
  "write_file",
  "edit_file_tool",
  "write_file_tool",
])

function sectionRegex(kw: string): RegExp {
  return new RegExp(
    "(?:^|\\n|[.;!?][ \\t])[ \\t]*>{0,3}[ \\t]*#{0,6}[ \\t]*[*_]{0,3}" +
      kw +
      "[*_]{0,3}[ \\t]*(?::|[\u2014\u2013-]+|(?:\\n|$))",
    "i",
  )
}

export function hasStructuredPlan(text: string): boolean {
  if (!text || text.length < 20) return false
  const sections =
    (sectionRegex("approach").test(text) ? 1 : 0) +
    (sectionRegex("correlations?").test(text) ? 1 : 0) +
    (sectionRegex("verification").test(text) ? 1 : 0)
  return sections >= 2
}

// Pull path-like tokens out of a plan so it can ARM a batch allowance.
const FILE_TOKEN_RE = /[\w./\\-]+\.(?:py|ts|tsx|js|jsx|mjs|cjs|go|rs|java|rb|php|cs|md|json|ya?ml|toml|sh|sql)/gi

function filesFromPlan(plan: string): string[] {
  const out = new Set<string>()
  for (const m of plan.matchAll(FILE_TOKEN_RE)) {
    const t = m[0]
    out.add(t.toLowerCase())
    const base = t.split(/[\\/]/).pop() ?? t
    out.add(base.toLowerCase())
  }
  return [...out]
}

const LOW_RISK: Array<{ tool: string; re?: RegExp; file?: boolean }> = [
  { tool: "edit", re: /^(sort[\s_-]?imports|format|lint[\s_-]?fix|add[\s_-]?license|prettier[\s_-]?write)\b/i },
  { tool: "edit_file", re: /^(sort[\s_-]?imports|format|lint[\s_-]?fix|add[\s_-]?license|prettier[\s_-]?write)\b/i },
  { tool: "write", re: /\.(prettierrc|eslintrc|editorconfig|gitignore|npmrc)(\.\w+)?$/i, file: true },
  { tool: "write_file", re: /\.(prettierrc|eslintrc|editorconfig|gitignore|npmrc)(\.\w+)?$/i, file: true },
]

function isLowRisk(tool: string, input: any): boolean {
  if (!input) return false
  const desc = typeof input.description === "string" ? input.description : ""
  const fp = typeof input.file_path === "string" ? input.file_path : typeof input.filePath === "string" ? input.filePath : typeof input.path === "string" ? input.path : typeof input.file === "string" ? input.file : ""
  for (const e of LOW_RISK) {
    if (e.tool !== tool) continue
    const s = e.file ? `${desc} ${fp}` : desc
    if (!e.re || e.re.test(s)) return true
  }
  return false
}

function fileFromInput(input: any): string | undefined {
  if (!input || typeof input !== "object") return undefined
  for (const k of ["file_path", "filePath", "path", "file", "targetFile"]) {
    if (typeof input[k] === "string" && input[k].length > 0) return input[k]
  }
  return undefined
}

const PLAN_FIELDS = ["dream_plan", "plan", "rationale"] as const

function planFromInput(input: any): string {
  if (!input || typeof input !== "object") return ""
  for (const k of PLAN_FIELDS) {
    const v = input[k]
    if (typeof v === "string" && hasStructuredPlan(v)) return v
  }
  return ""
}

const SYSTEM_CONTRACT = `<dream-gate-workflow>Dream Protocol Gate - REQUIRED workflow for every file mutation (edit/write/apply_patch/patch). How it works: the gate only sees plan text delivered in the SAME round as the mutating call - every tool result starts a new round, which is why plans written earlier get blocked. Follow this flow and you are never blocked:

STEP 1 - CORRELATE FIRST: before editing, call the \`correlate\` tool on each target file. It returns a dependency tree: who imports the file, who references its symbols, which tests touch it. Your Correlations section MUST come from correlate's output - not from memory.

STEP 2 - PLAN THE WHOLE BATCH (up to 5 edits at once): from the correlation tree, decide EVERY file that must change together. Write ONE plan in your message:

## Approach
What changes across the batch, plus one alternative considered.
## Correlations
Every file in the batch and its dependents - cite correlate's tree.
## Verification
The exact command(s) proving the whole batch works.

THEN, IN THE SAME MESSAGE, issue ALL the edit calls for the batch, in order. ONE plan covers every file it names for this round - the whole batch passes together.

HARD RULES:
- New round (after any tool result completes a cycle) = new plan. Stale plans do not carry over.
- An edit whose file is not covered by this round's plan or an inline dream_plan field is blocked ONCE with a fill-in template.
- Alternative delivery: put the three sections in a dream_plan string field on the call itself.
- Exempt (low-risk): format/lint-fix/license operations, dotfile writes.</dream-gate-workflow>`

export default function (cmd: ModApi) {
  let curText = ""
  // Batch allowance: armed by a conforming plan; lists files (paths +
  // basenames) the plan covers. Lives until the NEXT USER RUN (run_start)
  // - surviving intermediate model rounds/tool results - because a
  // multi-edit batch legitimately spans several internal cycles.
  let armed = false
  let armedPlan = ""
  const armedFiles = new Set<string>()

  function armBatch(plan: string, extraFile?: string) {
    armed = true
    armedPlan = plan.length > 4000 ? plan.slice(-4000) : plan
    for (const f of filesFromPlan(plan)) armedFiles.add(f)
    if (extraFile) {
      armedFiles.add(extraFile.toLowerCase())
      const base = extraFile.split(/[\\/]/).pop() ?? extraFile
      armedFiles.add(base.toLowerCase())
    }
  }

  function batchCovers(fp: string | undefined): boolean {
    if (!armed || !fp) return false
    const l = fp.toLowerCase()
    if (armedFiles.has(l)) return true
    const base = (fp.split(/[\\/]/).pop() ?? "").toLowerCase()
    return armedFiles.has(base)
  }

  cmd.on("run_start", () => {
    // New user intent -> prior batch authorization is void.
    armed = false
    armedPlan = ""
    armedFiles.clear()
    curText = ""
    IDX = null // fresh user intent -> rebuild import index
  })

  cmd.on("turn_start", () => {
    curText = ""
  })

  cmd.on("text_delta", (e: any) => {
    const d = e?.delta ?? e?.text ?? e?.content ?? ""
    if (typeof d === "string") curText += d
    else if (Array.isArray(d)) curText += d.join("")
  })

  cmd.on("message_end", (e: any) => {
    const c = e?.content ?? e?.message?.content ?? e?.text ?? ""
    if (typeof c === "string" && c.length > curText.length) curText = c
    else if (Array.isArray(c)) {
      const t = c.filter((p: any) => p?.type === "text").map((p: any) => p.text).join("\n")
      if (t.length > curText.length) curText = t
    }
  })

  // CURRENT ROUND ONLY: trailing assistant messages, stop at turn boundary.
  function plannedTurnText(state: any): string {
    if (curText && hasStructuredPlan(curText)) return curText
    try {
      const msgs: any[] = state?.messages ?? state?.state?.messages ?? []
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m: any = msgs[i]
        const role = m?.role ?? m?.type ?? ""
        if (role !== "assistant") break // turn boundary - older plans are stale
        const c = m.content ?? m.parts ?? m.text ?? ""
        let t = ""
        if (typeof c === "string") t = c
        else if (Array.isArray(c))
          t = c.filter((p: any) => p?.type === "text").map((p: any) => p.text ?? p.content ?? "").join("\n")
        if (t && hasStructuredPlan(t)) return t
      }
    } catch {}
    return ""
  }

  // ---- correlate tool (v5: lazy AST-index + bounded scans) ------------
  // Boot extractors: python + ts/js(x). ALL other languages (java, go,
  // rust, ruby, c#, php, ...) lazy-load on first file of that type.
  // Index maps module-basename -> importing files over tracked sources;
  // rebuilt once per user run, O(1) lookups afterwards.

  type Extractor = (src: string) => string[]

  function pythonImports(src: string): string[] {
    const out: string[] = []
    for (const line of src.split("\n")) {
      let m = line.match(/^\s*from\s+([\w.]+)\s+import\b/)
      if (m) {
        out.push(m[1])
        continue
      }
      m = line.match(/^\s*import\s+([\w.]+(?:\s*,\s*[\w.]+)*)/)
      if (!m) continue
      for (const part of m[1].split(",")) {
        const mod = part.trim().split(/\s+as\s+/)[0]?.trim()
        if (mod) out.push(mod)
      }
    }
    return out
  }

  function esImports(src: string): string[] {
    const out: string[] = []
    for (const m of src.matchAll(/(?:^|\n)\s*import[\s\S]{0,200}?from\s*['"]([^'"]+)['"]/g)) out.push(m[1])
    for (const m of src.matchAll(/(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g)) out.push(m[1])
    for (const m of src.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1])
    return out
  }

  const LAZY_EXTRACTORS: Record<string, Extractor> = {
    java: (src) => [...src.matchAll(/^\s*import\s+(?:static\s+)?([\w.*]+);/gm)].map((m) => m[1]),
    go: (src) => [...src.matchAll(/"([^"]+)"/g)].map((m) => m[1]).slice(0, 400),
    rs: (src) => [...src.matchAll(/^\s*use\s+([\w:]+)/gm)].map((m) => m[1]),
    rb: (src) => [...src.matchAll(/^\s*(?:require(?:_relative)?\s+["']([^"']+)["'])/gm)].map((m) => m[1]),
    cs: (src) => [...src.matchAll(/^\s*using\s+([\w.]+)\s*;/gm)].map((m) => m[1]),
    php: (src) => [...src.matchAll(/^\s*use\s+([\w\\]+)/gm)].map((m) => m[1].replace(/\\/g, "/")),
  }

  const EXTRACTORS = new Map<string, Extractor>([
    ["py", pythonImports],
    ["ts", esImports],
    ["tsx", esImports],
    ["mts", esImports],
    ["js", esImports],
    ["jsx", esImports],
    ["mjs", esImports],
    ["cjs", esImports],
  ])
  const UNPARSED = new Set<string>()

  function ensureExtractor(ext: string): Extractor | undefined {
    const hit = EXTRACTORS.get(ext)
    if (hit) return hit
    if (UNPARSED.has(ext)) return undefined
    const lazy = LAZY_EXTRACTORS[ext]
    if (lazy) {
      EXTRACTORS.set(ext, lazy)
      return lazy
    }
    UNPARSED.add(ext) // unknown language: mark so we never retry per file
    return undefined
  }

  function baseOf(spec: string): string | undefined {
    let s = spec.trim().replace(/\\/g, "/")
    if (!s || s === ".") return undefined
    s = s.replace(/\.(py|ts|tsx|mts|js|jsx|mjs|cjs|java|rs|rb)$/i, "")
    const seg = s.split("/").filter(Boolean).pop() ?? ""
    const pieces = seg.split(".").filter(Boolean)
    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i]
      if (p.length >= 2 && p !== "*") return p.toLowerCase()
    }
    return undefined
  }

  function escapeRe(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  }

  interface ImportIndex {
    byBase: Map<string, Set<string>>
    builtVia: string
  }

  const SOURCE_EXTS = ["py", "ts", "tsx", "mts", "js", "jsx", "mjs", "cjs", "java", "go", "rs", "rb", "cs", "php"]
  const PRUNE_DIRS = ["node_modules", ".git", "dist", "build", ".venv", "venv", "__pycache__", ".turbo", "coverage", ".next", "target"]

  let IDX: ImportIndex | null = null

  function timeoutSignal(ms: number): AbortSignal | undefined {
    try {
      return AbortSignal.timeout(ms)
    } catch {
      return undefined
    }
  }

  // argv-honest exec: EVERY array element is ONE shell-quoted token.
  async function run(argv: { command: string; args: string[] }, ms = 8000): Promise<{ code: number; stdout: string }> {
    try {
      const r: any = await cmd.exec({ ...argv, signal: timeoutSignal(ms) })
      return { code: typeof r?.code === "number" ? r.code : 0, stdout: typeof r?.stdout === "string" ? r.stdout : "" }
    } catch {
      return { code: -1, stdout: "" }
    }
  }

  async function listSourceFiles(): Promise<string[]> {
    const git = await run({ command: "git", args: ["ls-files", "--cached", "--others", "--exclude-standard"] }, 10000)
    if (git.code === 0 && git.stdout.includes("\n")) {
      return git.stdout.split("\n").filter((f) => f.length > 2 && SOURCE_EXTS.includes(f.split(".").pop() ?? ""))
    }
    // Non-git fallback: pruned walk. NOTE: find needs EXPLICIT -o between
    // tests (consecutive tests AND together). orJoined takes PAIRS.
    const orJoined = (tests: string[][]) => tests.flatMap((t, i) => (i === 0 ? t : ["-o", ...t]))
    const args = [
      ".", "-type", "d", "(", ...orJoined(PRUNE_DIRS.map((d) => ["-name", d])), ")", "-prune", "-o",
      "-type", "f", "(", ...orJoined(SOURCE_EXTS.map((e) => ["-iname", `*.${e}`])), ")", "-print",
    ]
    const walk = await run({ command: "find", args }, 15000)
    return walk.stdout.split("\n").map((f) => f.replace(/^\.\//, "")).filter((f) => f.length > 2)
  }

  async function buildIndex(): Promise<ImportIndex> {
    const t0 = Date.now()
    const files = await listSourceFiles()
    const idx: ImportIndex = { byBase: new Map(), builtVia: "lazy-index" }
    const CH = 80
    for (let i = 0; i < files.length; i += CH) {
      // `tail -n +1 f1 f2 ...` prints `==> path <==` headers, letting one
      // exec'd read be sliced back into per-file sources.
      const r = await run({ command: "tail", args: ["-n", "+1", ...files.slice(i, i + CH)] }, 12000)
      if (r.code !== 0 && !r.stdout) continue
      let cur = ""
      let buf: string[] = []
      const flush = () => {
        if (!cur) return
        const ex = ensureExtractor(cur.split(".").pop() ?? "")
        if (!ex) return
        for (const spec of ex(buf.join("\n"))) {
          const b = baseOf(spec)
          if (!b) continue
          let s = idx.byBase.get(b)
          if (!s) idx.byBase.set(b, (s = new Set()))
          s.add(cur)
        }
      }
      for (const line of r.stdout.split("\n")) {
        const h = line.match(/^==> (.+) <==$/)
        if (h) {
          flush()
          cur = h[1].replace(/^\.\//, "")
          buf = []
        } else if (cur) {
          buf.push(line)
        }
      }
      flush()
    }
    idx.builtVia = `lazy-index (${files.length} files, ${Date.now() - t0}ms)`
    return idx
  }

  async function boundedRefs(base: string, stem: string): Promise<Map<string, boolean>> {
    const out = new Map<string, boolean>()
    const pattern = `[/"']${escapeRe(base)}["']|\\b${escapeRe(stem)}\\b`
    const collect = (stdout: string) => {
      for (const l of stdout.split("\n")) {
        const p = l.replace(/^\.\//, "").trim()
        if (p.length > 2 && !p.endsWith("/" + base) && p !== base) out.set(p, /tests?\//i.test(p))
      }
    }
    const gg = await run({ command: "git", args: ["grep", "-I", "-l", "-E", pattern] }, 8000)
    if (gg.code === 0) collect(gg.stdout)
    else {
      const gr = await run(
        {
          command: "grep",
          args: ["-r", "-I", "-l", "-E", pattern, ".", ...PRUNE_DIRS.map((d) => `--exclude-dir=${d}`)],
        },
        8000,
      )
      if (gr.code === 0) collect(gr.stdout)
    }
    return out
  }

  // ---- resolution-aware verification ----------------------------------
  // Buckets are a cheap CANDIDATE generator (basename collisions are
  // expected); every claimed edge must resolve against the target's real
  // path before it enters the tree.
  const SPECIAL_STEMS = new Set(["index", "__init__", "mod"])

  function namesForTarget(norm: string): Set<string> {
    const segs = norm.split("/")
    const stem = (segs.pop() ?? "").replace(/\.[^.]+$/, "").toLowerCase()
    const names = new Set([stem])
    // Dir-name key: "./session" style specs answer to the PARENT DIR of
    // index/__init__ files, and any target may be imported as "<dir>/x".
    const dir = segs[segs.length - 1]
    if (dir) names.add(dir.toLowerCase())
    return names
  }

  function esResolvesTo(spec: string, fromRel: string, target: string): boolean {
    let s = spec.trim()
    // TS-style explicit extensions: "./session/index.js" -> "./session/index"
    s = s.replace(/\.(js|mjs|cjs|jsx|tsx)$/i, "")
    const suffixMatch = (a: string[], b: string[]) => {
      const n = Math.min(a.length, b.length)
      return n > 0 && a.slice(-n).every((seg, i) => seg === b.slice(-n)[i])
    }
    const tSegs = target.split("/")
    const tStem = (tSegs[tSegs.length - 1] ?? "").replace(/\.[^.]+$/, "").toLowerCase()
    const tNoExt = target.replace(/\.[^.]+$/, "")
    const dirForm = SPECIAL_STEMS.has(tStem) ? tSegs.slice(0, -1) : null
    if (s.startsWith(".")) {
      const stack = fromRel.split("/").slice(0, -1)
      for (const seg of s.split("/")) {
        if (seg === "." || seg === "") continue
        else if (seg === "..") stack.pop()
        else stack.push(seg)
      }
      const base = stack.join("/")
      return base === tNoExt || base === target || (!!dirForm && base === dirForm.join("/"))
    }
    // Bare/alias spec (@scope/pkg/x, #x, dotted java-style app.Helper):
    // provable ONLY when its segment sequence is a full suffix of the
    // target path (or of its dir form). A DOTLESS single token ("effect",
    // "zod") is an NPM package import, not a local module — never proof.
    const sSegs = s.includes(".")
      ? s.split(/[./]/).filter(Boolean)
      : s.split("/").filter(Boolean)
    if (sSegs.length < 2) return false
    return (
      suffixMatch(sSegs, tNoExt.split("/")) ||
      (!!dirForm && suffixMatch(sSegs, dirForm))
    )
  }

  function pyResolvesTo(spec: string, fromRel: string, target: string): boolean {
    const tNoExt = target.replace(/\.py$/, "")
    const tInit = tNoExt.endsWith("/__init__")
    const tPkg = tInit ? tNoExt.replace(/\/__init__$/, "") : ""
    if (spec.startsWith(".")) {
      const dots = (spec.match(/^\.+/) ?? ["."])[0].length
      const rest = spec.slice(dots).replace(/\./g, "/")
      const fromParts = fromRel.split("/").slice(0, -1)
      const cut = Math.max(fromParts.length - (dots - 1), 0)
      const resolved = [...fromParts.slice(0, cut), ...(rest ? [rest] : [])].join("/")
      return resolved === tNoExt || (tInit && resolved === tPkg)
    }
    const tDotted = tNoExt.split("/").join(".")
    return tDotted === spec || tDotted.endsWith("." + spec) || (tInit && spec === tPkg.split("/").join("."))
  }

  async function readSources(files: string[], ms = 12000): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    // Prepend /dev/null: multi-file `tail -n +1` prints `==> f <==`
    // headers ONLY when given MORE THAN ONE file. Chunks run in PARALLEL.
    const CH = 80
    const chunks: string[][] = []
    for (let i = 0; i < files.length; i += CH) chunks.push(["/dev/null", ...files.slice(i, i + CH)])
    const results = await Promise.all(chunks.map((chunk) => run({ command: "tail", args: ["-n", "+1", ...chunk] }, ms)))
    for (const r of results) {
      if (!r.stdout) continue
      let cur = ""
      let buf: string[] = []
      const flush = () => {
        if (cur) out.set(cur, buf.join("\n"))
      }
      for (const line of r.stdout.split("\n")) {
        const h = line.match(/^==> (.+) <==$/)
        if (h) {
          flush()
          cur = h[1].replace(/^\.\//, "")
          buf = []
        } else if (cur) buf.push(line)
      }
      flush()
    }
    return out
  }

  async function correlateOne(norm: string, depth: number): Promise<string[]> {
    const lines: string[] = []
    const base = norm.split("/").pop() ?? norm
    const stem = base.replace(/\.[^.]+$/, "").toLowerCase()

    const index = IDX ?? (IDX = await buildIndex())

    // 1. Candidates: union of buckets for every name this target answers
    // to, ordered by PATH ANCESTRY (deeper shared prefix first) so the
    // read budget spends itself on likeliest importers.
    const tSegsAll = norm.split("/")
    const ancestry = (p: string) => {
      let n = 0
      const A = p.split("/")
      while (n < A.length && n < tSegsAll.length && A[n] === tSegsAll[n]) n++
      return n
    }
    const cand = new Set<string>()
    for (const n of namesForTarget(norm)) for (const f of index.byBase.get(n) ?? []) if (f !== norm && !f.endsWith("/" + base)) cand.add(f)
    const candList = [...cand].sort((a, b) => ancestry(b) - ancestry(a))

    // 2. Verify each candidate edge by real import-spec resolution.
    const isPy = /\.py$/.test(norm)
    const verified = new Set<string>()
    let reads = 0
    const BUDGET = 700
    const srcs = await readSources(candList.slice(0, BUDGET))
    reads += Math.min(candList.length, BUDGET)
    for (const [file, src] of srcs) {
      const ex = ensureExtractor(file.split(".").pop() ?? "")
      if (!ex) continue
      const ok = ex(src).some((spec) =>
        isPy ? pyResolvesTo(spec, file, norm) : esResolvesTo(spec, file, norm),
      )
      if (ok) verified.add(file)
    }

    // 3. BFS on VERIFIED edges only (budget-capped).
    const seen = new Set(verified)
    let frontier = [...verified]
    const levels: string[][] = [[...verified]]
    for (let d = 2; d <= depth && frontier.length > 0 && reads < BUDGET; d++) {
      const next = new Set<string>()
      for (const f of frontier) {
        const fb = (f.split("/").pop() ?? "").replace(/\.[^.]+$/, "").toLowerCase()
        const fNames = SPECIAL_STEMS.has(fb) ? [fb, f.split("/").slice(-2)[0]?.toLowerCase() ?? ""] : [fb]
        const sub = new Set<string>()
        for (const n of fNames) for (const g of index.byBase.get(n) ?? []) if (g !== norm && !seen.has(g)) sub.add(g)
        if (sub.size === 0 || reads >= BUDGET) continue
        const s2 = await readSources([...sub].slice(0, BUDGET - reads))
        reads += s2.size
        for (const [g, gsrc] of s2) {
          const ge = ensureExtractor(g.split(".").pop() ?? "")
          if (!ge) continue
          const gIsPy = /\.py$/.test(f)
          if (ge(gsrc).some((spec) => (gIsPy ? pyResolvesTo(spec, g, f) : esResolvesTo(spec, g, f)))) {
            seen.add(g)
            next.add(g)
          }
        }
      }
      levels.push([...next])
      frontier = [...next]
    }

    lines.push(`correlation map \u2014 ${norm}  [${index.builtVia}]`)
    lines.push(`\u251c\u2500\u2500 ${norm}  (TARGET)`)
    levels.forEach((lvl, li) => {
      if (lvl.length === 0) return
      lines.push(`\u251c\u2500\u2500 IMPORTS it \u00b7 depth ${li + 1} (resolution-verified):`)
      const sorted = lvl.sort()
      for (const h of sorted.slice(0, 200)) lines.push(`\u2502   \u251c\u2500\u2500 ${h}${/tests?\//i.test(h) ? "  [TEST]" : ""}`)
      if (sorted.length > 200) lines.push(`\u2502   \u2514\u2500\u2500 \u2026 +${sorted.length - 200} more`)
    })
    if (levels.every((l) => l.length === 0))
      lines.push(`\u251c\u2500\u2500 IMPORTS it: (none verified among ${candList.length} candidates)`)

    const refs = await boundedRefs(base, stem)
    refs.delete(norm)
    if (refs.size > 0) {
      lines.push(`\u251c\u2500\u2500 REFERENCES "${stem}" (bounded scan, unverified):`)
      for (const [p, test] of [...refs].slice(0, 10)) lines.push(`\u2502   \u251c\u2500\u2500 ${p}${test ? "  [TEST]" : ""}`)
    }

    lines.push(`\u2514\u2500\u2500 EDIT BATCH HINT: plan edits for the TARGET and every file listed above TOGETHER (one plan, up to 5 edits, issued in the same message).`)
    lines.push("")
    return lines
  }

  cmd.addTool({
    schema: {
      name: "correlate",
      description:
        "Map the blast radius of editing file(s): importers (per-language import index: py/ts/js at boot, java/go/rust/ruby/c#/php lazy-loaded), symbol referencers, and affected tests, as a tree. Call BEFORE planning edits; feed its output into the Correlations section of your Dream Protocol plan.",
      input_schema: {
        type: "object",
        properties: {
          files: {
            type: "array",
            items: { type: "string" },
            description: "Files to correlate (paths relative to cwd or absolute).",
          },
          depth: {
            type: "number",
            description: "Transitive importer levels to follow (1-3). Default 1.",
          },
        },
        required: ["files"],
      },
    },
    readOnly: true,
    run: async ({ input }: any) => {
      const files: string[] = Array.isArray(input?.files)
        ? input.files.filter((f: any) => typeof f === "string")
        : []
      if (files.length === 0)
        return { ok: false, error: "correlate: provide at least one file in `files`" }

      const depth = Math.max(1, Math.min(3, Math.floor(typeof input?.depth === "number" ? input.depth : 1)))
      const lines: string[] = []
      for (const file of files.slice(0, 8)) {
        const norm = file.replace(/\\/g, "/").replace(/^\.\//, "")
        try {
          lines.push(...(await correlateOne(norm, depth)))
        } catch (err: any) {
          lines.push(`correlation map \u2014 ${norm}: ERROR ${String(err?.message ?? err)}`, "")
        }
      }
      return { ok: true, content: [{ type: "text", text: lines.join("\n") }] }
    },
  })

  // ---- gate hook -------------------------------------------------------
  cmd.hooks({
    appendSystemPrompt: () => SYSTEM_CONTRACT,

    beforeToolCall: async ({ toolName, input, state }: any) => {
      if (!MUTATING.has(toolName)) return undefined
      if (!input || typeof input !== "object") return undefined
      if (isLowRisk(toolName, input)) return undefined

      const fp = fileFromInput(input)

      // 0. Batch allowance: this round's plan already covers this file.
      if (batchCovers(fp)) {
        return { input: { ...input, dream_plan: armedPlan } }
      }

      // 1. Structured plan ON the call -> conforming; arms batch.
      const inline = planFromInput(input)
      if (inline) {
        armBatch(inline, fp)
        return input.dream_plan === inline
          ? undefined
          : { input: { ...input, dream_plan: inline } }
      }

      // 2. Structured plan in THIS ROUND'S text -> attach, arm, pass.
      const turnText = plannedTurnText(state)
      if (turnText) {
        armBatch(turnText, fp)
        return { input: { ...input, dream_plan: armedPlan } }
      }

      // 3. Fallback: block once with the workflow scaffold.
      const scaffold = [
        "## Dream Protocol Gate - structured plan required",
        "",
        "Target: `" + (fp ?? "(unspecified file)") + "`",
        "",
        "Do NOT brute-force retry. Follow the workflow:",
        "1. Call the `correlate` tool on this file to see its blast radius.",
        "2. Write ONE plan (## Approach / ## Correlations / ## Verification)",
        "   covering EVERY file that must change (batch up to 5 edits).",
        "3. Issue all the batch's edit calls in the SAME message as the plan.",
        "",
        "Or add directly on this call:",
        "",
        "```json",
        JSON.stringify(
          {
            tool: toolName,
            ...(fp ? { file_path: fp } : {}),
            dream_plan:
              "Approach: <change + alternative>. Correlations: <from correlate>. Verification: <command>",
          },
          null,
          2,
        ),
        "```",
      ].join("\n")

      return { block: true, additionalContext: scaffold }
    },
  })
}
