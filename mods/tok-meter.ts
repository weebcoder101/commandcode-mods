// tok-meter — live tok/s · total tokens · cost in the TUI footer
// Data: model_request_start/end + text_delta streaming events; prices: Command Code model catalog ($/1M).
import type {ModApi} from '@commandcode/harness';

interface Rates {
	readonly in: number;
	readonly out: number;
	readonly cacheRead?: number;
	readonly cacheWrite?: number;
}

// $/1M tokens — transcribed from the Command Code models catalog (docs/resources/pricing-limits)
const PRICES: ReadonlyArray<readonly [prefix: string, r: Rates]> = [
	['claude-fable-5', {in: 10, out: 50, cacheRead: 1, cacheWrite: 12.5}],
	['claude-opus-5', {in: 5, out: 25, cacheRead: 0.5, cacheWrite: 6.25}],
	['claude-opus-4-8', {in: 5, out: 25, cacheRead: 0.5, cacheWrite: 6.25}],
	['claude-opus-4-7', {in: 5, out: 25, cacheRead: 0.5, cacheWrite: 6.25}],
	['claude-sonnet-5', {in: 2, out: 10, cacheRead: 0.2, cacheWrite: 2.5}],
	['claude-sonnet-4-6', {in: 3, out: 15, cacheRead: 0.3, cacheWrite: 3.75}],
	['claude-haiku-4-5', {in: 1, out: 5, cacheRead: 0.1, cacheWrite: 1.25}],
	['gpt-5.6-sol', {in: 5, out: 30, cacheRead: 0.5, cacheWrite: 6.25}],
	['gpt-5.6-terra', {in: 2, out: 12, cacheRead: 0.2, cacheWrite: 2.5}],
	['gpt-5.6-luna', {in: 0.2, out: 1.2, cacheRead: 0.02, cacheWrite: 0.25}],
	['gpt-5.5', {in: 5, out: 30, cacheRead: 0.5}],
	['gpt-5.4-mini', {in: 0.75, out: 4.5, cacheRead: 0.075}],
	['gpt-5.4', {in: 2.5, out: 15, cacheRead: 0.25}],
	['gpt-5.3-codex', {in: 2, out: 8, cacheRead: 0.5}],
	['google/gemini-3.7-flash', {in: 0.75, out: 3.75, cacheRead: 0.075, cacheWrite: 0.04167}],
	['google/gemini-3.6-flash', {in: 1.5, out: 7.5, cacheRead: 0.15}],
	['google/gemini-3.5-flash-lite', {in: 0.3, out: 2.5, cacheRead: 0.03}],
	['google/gemini-3.5-flash', {in: 1.5, out: 9, cacheRead: 0.15}],
	['google/gemini-3.1-flash-lite', {in: 0.25, out: 1.5, cacheRead: 0.03}],
	['xai/grok-4.6', {in: 2, out: 6, cacheRead: 0.5}],
	['xai/grok-4.5', {in: 2, out: 6, cacheRead: 0.5}],
	['deepseek/deepseek-v4-pro', {in: 0.66, out: 1.98, cacheRead: 0.022}],
	['deepseek/deepseek-v4-flash', {in: 0.22, out: 0.66, cacheRead: 0.007}],
	['moonshotai/Kimi-K3', {in: 3, out: 15, cacheRead: 0.3}],
	['moonshotai/Kimi-K2.7-Code-Highspeed', {in: 1.9, out: 8, cacheRead: 0.38}],
	['moonshotai/Kimi-K2.7-Code', {in: 0.95, out: 4, cacheRead: 0.19}],
	['zai-org/GLM', {in: 1.4, out: 4.4, cacheRead: 0.26}],
	['MiniMaxAI/', {in: 0.3, out: 1.2, cacheRead: 0.06}],
	['stealth/ox-alpha', {in: 0, out: 0, cacheRead: 0}],
];

function ratesFor(model: string): Rates | undefined {
	const m = model.toLowerCase();
	let hit: Rates | undefined;
	let len = 0;
	for (const [p, r] of PRICES) {
		if (m.startsWith(p.toLowerCase()) && p.length > len) {
			hit = r;
			len = p.length;
		}
	}
	return hit;
}

const isFree = (r: Rates): boolean => r.in === 0 && r.out === 0 && (r.cacheRead ?? 0) === 0;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

interface Usage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

function parseUsage(u: unknown): Usage {
	const o = (u ?? {}) as Record<string, unknown>;
	return {
		input: num(o.inputTokens ?? o.input_tokens ?? o.input),
		output: num(o.outputTokens ?? o.output_tokens ?? o.output),
		cacheRead: num(o.cacheReadTokens ?? o.cache_read_input_tokens ?? o.cacheRead),
		cacheWrite: num(o.cacheCreationTokens ?? o.cache_creation_input_tokens ?? o.cacheWrite),
	};
}

function costOf(u: Usage, r: Rates | undefined): {cost: number; partial: boolean; free: boolean} {
	if (!r) return {cost: 0, partial: true, free: false};
	const c = (u.input * r.in + u.output * r.out + u.cacheRead * (r.cacheRead ?? 0)) / 1e6;
	const cwBilled = r.cacheWrite !== undefined ? (u.cacheWrite * r.cacheWrite) / 1e6 : 0;
	return {
		cost: c + cwBilled,
		partial: u.cacheWrite > 0 && r.cacheWrite === undefined,
		free: isFree(r),
	};
}

const fmtK = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);
const fmtCost = (n: number): string =>
	n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(4)}`;

const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[22m';
const DIM_OFF = '\x1b[22m';

export default function (cmd: ModApi) {
	let tot: Usage = {input: 0, output: 0, cacheRead: 0, cacheWrite: 0};
	let costTotal = 0;
	let anyUnpriced = false;
	let anyUsage = false;
	let perModel = new Map<string, {u: Usage; cost: number}>();
	let reqStart = 0;
	let firstDeltaAt = 0;
	let modelInFlight = '';
	let lastTps = 0;

	const repaint = () => {
		if (!cmd.ui.capabilities.status) return;
		const parts = [
			lastTps > 0 ? `${BOLD}${lastTps.toFixed(1)}${RESET}${DIM} tok/s${DIM_OFF}` : null,
			tot.cacheRead > 0
				? `${DIM}↑ ${fmtK(tot.input)}${DIM_OFF}${DIM}+${fmtK(tot.cacheRead)}c ↓ ${fmtK(tot.output)}${DIM_OFF}`
				: `${DIM}↑ ${fmtK(tot.input)}${DIM_OFF} ${DIM}↓ ${fmtK(tot.output)}${DIM_OFF}`,
			costTotal > 0
				? `${fmtCost(costTotal)}${anyUnpriced ? '+' : ''}`
				: anyUnpriced
					? `${DIM}$—${DIM_OFF}`
					: anyUsage
						? `${DIM}$0 · free route${DIM_OFF}`
						: null,
		].filter((p): p is string => p !== null);
		cmd.ui.setStatus(parts.join(` ${DIM}·${DIM_OFF} `));
	};

	cmd.on('model_request_start', data => {
		reqStart = Date.now();
		firstDeltaAt = 0;
		modelInFlight = String((data as {model?: string} | undefined)?.model ?? '');
	});

	// tok/s over the true streaming window: first token → end (excludes TTFT/thinking/retries)
	cmd.on('text_delta', () => {
		if (firstDeltaAt === 0) firstDeltaAt = Date.now();
	});

	cmd.on('model_request_end', data => {
		const d = (data ?? {}) as {model?: string; usage?: unknown};
		const u = parseUsage(d.usage);
		const streamMs = firstDeltaAt > 0 ? Date.now() - firstDeltaAt : 0;
		// wall-clock fallback only when the host doesn't stream deltas
		const elapsedMs = streamMs > 0 ? streamMs : Math.max(1, reqStart > 0 ? Date.now() - reqStart : 1);
		if (u.output > 0) lastTps = u.output / (elapsedMs / 1000);
		const r = ratesFor(d.model ?? modelInFlight);
		const {cost, partial} = costOf(u, r);
		if (u.input + u.output + u.cacheRead + u.cacheWrite > 0) anyUsage = true;
		if (!r || partial) anyUnpriced = true;
		costTotal += cost;
		tot = {
			input: tot.input + u.input,
			output: tot.output + u.output,
			cacheRead: tot.cacheRead + u.cacheRead,
			cacheWrite: tot.cacheWrite + u.cacheWrite,
		};
		const key = d.model ?? modelInFlight ?? 'unknown';
		const prev = perModel.get(key) ?? {u: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0}, cost: 0};
		perModel.set(key, {
			u: {
				input: prev.u.input + u.input,
				output: prev.u.output + u.output,
				cacheRead: prev.u.cacheRead + u.cacheRead,
				cacheWrite: prev.u.cacheWrite + u.cacheWrite,
			},
			cost: prev.cost + cost,
		});
		repaint();
	});

	cmd.on('turn_end', () => repaint());

	cmd.on('run_end', () => repaint());

	cmd.addCommand({
		name: 'tokens',
		description: 'Show session token usage and cost',
		handler: ({args}) => {
			const sub = (args ?? '').trim().toLowerCase();
			if (sub === 'reset') {
				tot = {input: 0, output: 0, cacheRead: 0, cacheWrite: 0};
				costTotal = 0;
				anyUnpriced = false;
				anyUsage = false;
				perModel = new Map();
				lastTps = 0;
				repaint();
				return {message: 'Token meter reset.'};
			}
			const lines: string[] = [];
			lines.push(
				`↑ ${(tot.input + tot.cacheRead).toLocaleString()} in (incl. ${tot.cacheRead.toLocaleString()} cached)` +
					` · ↓ ${tot.output.toLocaleString()} out` +
					(tot.cacheWrite > 0 ? ` · ${tot.cacheWrite.toLocaleString()} cache-w` : ''),
			);
			for (const [m, {u, cost}] of [...perModel.entries()].sort((a, b) => b[1].cost - a[1].cost)) {
				const r = ratesFor(m);
				const c = !r ? '$—' : isFree(r) ? 'incl.' : fmtCost(cost);
				lines.push(`  ${m}: ↓${fmtK(u.output)} / ↑${fmtK(u.input + u.cacheRead)} · ${c}`);
			}
			const totalStr =
				costTotal > 0
					? `${fmtCost(costTotal)}${anyUnpriced ? '+ (some usage unpriced)' : ''}`
					: anyUnpriced
						? '$— (unpriced models)'
						: anyUsage
							? '$0 (free-route models)'
							: 'no usage yet';
			lines.push(`total: ${totalStr}` + (lastTps > 0 ? ` · last ${lastTps.toFixed(1)} tok/s` : ''));
			return {message: lines.join('\n')};
		},
	});

	repaint();
}
