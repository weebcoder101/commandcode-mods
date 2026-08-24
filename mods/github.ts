/// <reference path="../modapi.d.ts" />
// github — ported from dreamcode .opencode/tool/github-{pr-search,triage}.ts
// Envelope translated: @opencode-ai/plugin tool({args, execute}) → cmd.addTool({schema, run}).
//
// Contract fixes from the review:
//   - ONE deduped gh() helper (was byte-identical in both source files)
//   - GITHUB_TOKEN presence gate at factory top — never send "Bearer undefined"
import type { ModApi } from "@commandcode/harness"

const OWNER = "anomalyco"
const REPO = "opencode"

async function gh(endpoint: string, init?: RequestInit): Promise<any> {
	const token = process.env.GITHUB_TOKEN
	if (!token) throw new Error("GITHUB_TOKEN not set — github tools disabled")
	const r = await fetch(`https://api.github.com${endpoint}`, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"Content-Type": "application/json",
			...(init?.headers ?? {}),
		},
	})
	if (!r.ok) throw new Error(`GitHub API ${r.status} ${r.statusText}`)
	return r.json()
}

const TEAM = {
	tui: ["kommander", "simonklee"],
	desktop_web: ["Hona", "Brendonovich"],
	core: ["jlongster", "rekram1-node", "nexxeln", "kitlangton", "starptech"],
	inference: ["fwang", "MrMushrooooom", "starptech"],
	windows: ["Hona"],
} as const

export default function (cmd: ModApi) {
	cmd.addTool({
		schema: {
			name: "github_pr_search",
			description: `Search GitHub pull requests by title and description in ${OWNER}/${REPO}.
Returns PR number+title+URL per result. Use for finding prior work, related changes, review history.`,
			input_schema: {
				type: "object",
				properties: {
					query: { type: "string", description: "Keywords for PR titles/descriptions." },
					limit: { type: "number", description: "Max results (default 10)." },
					offset: { type: "number", description: "Results to skip (default 0)." },
				},
				required: ["query"],
			},
		},
		readOnly: true,
		run: async ({ input }: any) => {
			try {
				const limit = Number(input.limit ?? 10)
				const offset = Number(input.offset ?? 0)
				const page = Math.floor(offset / limit) + 1
				const q = encodeURIComponent(`${String(input.query ?? "")} repo:${OWNER}/${REPO} type:pr state:open`)
				const result = await gh(`/search/issues?q=${q}&per_page=${limit}&page=${page}&sort=updated&order=desc`)
				if (!result?.total_count) {
					return { ok: true, content: [{ type: "text", text: `No PRs found matching "${input.query}"` }] }
				}
				const prs = (result.items ?? []) as Array<{ title: string; html_url: string }>
				if (prs.length === 0) {
					return { ok: true, content: [{ type: "text", text: `No other PRs found matching "${input.query}"` }] }
				}
				const text = `Found ${result.total_count} PRs (showing ${prs.length}):\n\n${prs
					.map(pr => `${pr.title}\n${pr.html_url}`)
					.join("\n\n")}`
				return { ok: true, content: [{ type: "text", text }] }
			} catch (e: any) {
				return { ok: false, error: `github_pr_search failed: ${e?.message ?? e}` }
			}
		},
	})

	cmd.addTool({
		schema: {
			name: "github_triage_assign",
			description: `Assign a GitHub issue in ${OWNER}/${REPO} to a random member of the given team.
Requires ISSUE_NUMBER env var (CI context) and GITHUB_TOKEN with write access.`,
			input_schema: {
				type: "object",
				properties: {
					team: {
						type: "string",
						enum: Object.keys(TEAM),
						description: "The owning team.",
					},
				},
				required: ["team"],
			},
		},
		readOnly: false,
		run: async ({ input }: any) => {
			try {
				const team = String(input.team ?? "") as keyof typeof TEAM
				const members = TEAM[team]
				if (!members) return { ok: false, error: `Unknown team '${input.team}'` }
				const issue = parseInt(process.env.ISSUE_NUMBER ?? "", 10)
				if (!issue) return { ok: false, error: "ISSUE_NUMBER env var not set" }
				const assignee = members[Math.floor(Math.random() * members.length)]!
				await gh(`/repos/${OWNER}/${REPO}/issues/${issue}/assignees`, {
					method: "POST",
					body: JSON.stringify({ assignees: [assignee] }),
				})
				return {
					ok: true,
					content: [{ type: "text", text: `Assigned @${assignee} from ${team} to issue #${issue}` }],
				}
			} catch (e: any) {
				return { ok: false, error: `github_triage_assign failed: ${e?.message ?? e}` }
			}
		},
	})
}
