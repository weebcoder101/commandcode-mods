// sidebar — OpenCode-style vitals for CMDC: context meter · model · branch in the
// footer, plus a recap feed entry at each run end. Second setStatus segment
// (composes beside tok-meter; one segment per mod renders in load order).
import type {ModApi} from '@commandcode/harness';
import {execSync} from 'child_process';

const DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[22m', DIM_OFF = '\x1b[22m';
const ACCENT = '\x1b[35m', ACCENT_OFF = '\x1b[39m'; // magenta like the reference bar

const CONTEXT_WINDOWS: ReadonlyArray<readonly [prefix: string, ctx: number]> = [
	['claude-fable-5', 1_000_000], ['claude-opus', 1_000_000], ['claude-sonnet', 1_000_000],
	['claude-haiku', 200_000],
	['gpt-5.6-sol', 1_050_000], ['gpt-5.6-terra', 1_050_000], ['gpt-5.6-luna', 1_050_000],
	['gpt-5', 400_000],
	['google/gemini', 1_000_000], ['deepseek', 1_000_000], ['moonshotai/kimi-k3', 1_000_000],
	['zai-org/glm-5.3', 1_000_000], ['qwen/qwen3.8-max', 1_000_000], ['qwen/', 262_000],
	['xai/grok', 500_000], ['stealth/ox-alpha', 1_050_000],
];

function contextWindow(model: string): number {
	const m = model.toLowerCase();
	for (const [p, c] of CONTEXT_WINDOWS) if (m.startsWith(p.toLowerCase())) return c;
	return 200_000;
}

const shortModel = (m: string): string => {
	const tail = m.includes('/') ? m.split('/').pop()! : m;
	return tail.length > 22 ? tail.slice(0, 21) + '…' : tail;
};

const fmtK = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);

export default function (cmd: ModApi) {
	let ctxUsed = 0;          // last request's inputTokens ≈ live context size
	let ctxWindow = 200_000;
	let model = '';
	let branch = '';
	let branchAt = 0;
	let filesTouched = new Set<string>();
	let toolCalls = 0;
	let lastPrompt = '';

	const gitBranch = (): string => {
		if (branch && Date.now() - branchAt < 5000) return branch;
		try {
			branch = execSync('git rev-parse --abbrev-ref HEAD', {cwd: cmd.cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 1500}).toString().trim();
			branchAt = Date.now();
		} catch { branch = ''; }
		return branch;
	};

	const bar = (pct: number): string => {
		const cells = 10;
		const fill = Math.min(cells, Math.round((pct / 100) * cells));
		return '█'.repeat(fill) + '░'.repeat(cells - fill);
	};

	const repaint = () => {
		if (!cmd.ui.capabilities.status) return;
		const pct = ctxWindow > 0 ? Math.min(100, Math.round((ctxUsed / ctxWindow) * 100)) : 0;
		const hot = pct >= 80;
		const parts = [
			`${DIM}${bar(pct)}${DIM_OFF} ${hot ? ACCENT : ''}${BOLD}${pct}%${RESET}${hot ? ACCENT_OFF : DIM_OFF}`,
			model ? `${DIM}${shortModel(model)}${DIM_OFF}` : null,
			gitBranch() ? `${DIM}${branch}${DIM_OFF}` : null,
		].filter((p): p is string => p !== null);
		cmd.ui.setStatus(parts.join(` ${DIM}·${DIM_OFF} `));
	};

	cmd.on('model_request_end', data => {
		const d = (data ?? {}) as {model?: string; usage?: {inputTokens?: number}};
		if (d.model) model = d.model;
		ctxWindow = contextWindow(model);
		const inp = d.usage?.inputTokens;
		if (typeof inp === 'number' && Number.isFinite(inp) && inp > 0) ctxUsed = inp;
		repaint();
	});

	cmd.on('turn_start', () => repaint());

	cmd.on('tool_completed', data => {
		toolCalls += 1;
		const d = (data ?? {}) as {result?: unknown};
		// crude path extraction from result text — good enough for a recap hint
		const text = typeof d.result === 'string' ? d.result : JSON.stringify(d.result ?? '');
		for (const m of text.matchAll(/\/(?:home|mnt|tmp|Users)[\w./@ -]{3,120}/g)) {
			if (filesTouched.size < 12) filesTouched.add(m[0].trim());
		}
	});

	cmd.on('run_end', () => {
		if (!cmd.ui.capabilities.status) return;
		if (toolCalls === 0) return;
		const lines = [
			`${ACCENT}▸ recap${ACCENT_OFF} ${DIM}· ${toolCalls} tool call(s)${filesTouched.size ? ` · ${filesTouched.size} file(s)` : ''}${DIM_OFF}`,
		];
		for (const f of [...filesTouched].slice(0, 4)) lines.push(`  ${DIM}${f}${DIM_OFF}`);
		if (filesTouched.size > 4) lines.push(`  ${DIM}+${filesTouched.size - 4} more${DIM_OFF}`);
		try { cmd.showEntry('sidebar-recap', {text: lines.join('\n')}); } catch {}
		toolCalls = 0;
		filesTouched = new Set();
	});

	cmd.addCommand({
		name: 'vitals',
		description: 'Show session vitals: context, model, branch',
		handler: () => {
			const pct = ctxWindow > 0 ? Math.min(100, Math.round((ctxUsed / ctxWindow) * 100)) : 0;
			return {
				message: [
					`context  ${bar(pct)} ${pct}%  (${fmtK(ctxUsed)} / ${fmtK(ctxWindow)})`,
					`model    ${model || '(none yet)'}`,
					`branch   ${gitBranch() || '(no git)'}`,
					`cwd      ${cmd.cwd}`,
				].join('\n'),
			};
		},
	});

	repaint();
}
