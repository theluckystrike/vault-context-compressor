export const FREE_MAX_NOTES = 15;
export const FREE_MAX_TOKENS = 16000;
export const PRO_MAX_NOTES = 250;
export const PRO_MAX_TOKENS = 200000;

export type BundlePreset = 'claude-code' | 'cursor' | 'codex' | 'mcp-resource';

export interface VaultNoteDoc {
	path: string;
	title: string;
	content: string;
	folder?: string;
	tags?: string[];
	links?: string[];
	mtimeMs?: number;
}

export interface StripOptions {
	stripFrontmatter?: boolean;
	stripComments?: boolean;
	stripCallouts?: boolean;
	stripImages?: boolean;
}

export interface SelectedNoteBundle {
	path: string;
	title: string;
	score: number;
	hopDepth: number;
	rawTokens: number;
	compressedTokens: number;
	savedTokens: number;
	truncated: boolean;
	compressedContent: string;
}

export interface ExcludedNoteInfo {
	path: string;
	title: string;
	score: number;
	reason: 'budget' | 'cap' | 'empty';
}

export interface ContextBundleInput {
	notes: VaultNoteDoc[];
	rootPath?: string;
	query?: string;
	tokenBudget?: number;
	maxHops?: number;
	preset?: BundlePreset;
	scopeFolder?: string;
	stripFrontmatter?: boolean;
	stripComments?: boolean;
	stripCallouts?: boolean;
	stripImages?: boolean;
	isPro?: boolean;
}

export interface ContextBundleReport {
	preset: BundlePreset;
	effectiveBudget: number;
	candidateCount: number;
	selectedNotes: SelectedNoteBundle[];
	excludedNotes: ExcludedNoteInfo[];
	totalRawTokens: number;
	totalCompressedTokens: number;
	savedTokens: number;
	savingsPercent: number;
	budgetUsedPercent: number;
	truncated: boolean;
	proNoticeNeeded: boolean;
	bundleMarkdown: string;
	mcpManifestJson: string;
}

const WIKILINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const WORD_RE = /[a-z0-9_]+/gi;

export function estimateTokens(text: string): number {
	if (!text) return 0;
	const trimmed = text.trim();
	if (!trimmed) return 0;
	// Deterministic BPE-calibrated heuristic: ~3.7 chars per token for prose/code mix + symbol weight.
	const words = trimmed.split(/\s+/).filter(Boolean).length;
	const charEstimate = Math.ceil(trimmed.length / 3.8);
	const punctCount = (trimmed.match(/[{}()[\]<>:;,./=+-]/g) ?? []).length;
	return Math.max(1, Math.round(Math.max(charEstimate, words * 1.25) + punctCount * 0.12));
}

export function extractWikilinks(markdown: string): string[] {
	const found = new Set<string>();
	let m: RegExpExecArray | null;
	WIKILINK_RE.lastIndex = 0;
	while ((m = WIKILINK_RE.exec(markdown)) !== null) {
		const target = m[1]?.trim();
		if (target) found.add(target);
	}
	return [...found];
}

export function stripBoilerplate(markdown: string, options: StripOptions = {}): string {
	const stripFrontmatter = options.stripFrontmatter ?? true;
	const stripComments = options.stripComments ?? true;
	const stripCallouts = options.stripCallouts ?? false;
	const stripImages = options.stripImages ?? true;

	let out = markdown.replace(/\r\n/g, '\n');

	if (stripFrontmatter) {
		out = out.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '');
	}

	if (stripComments) {
		out = out.replace(/<!--[\s\S]*?-->/g, '');
		out = out.replace(/%%[\s\S]*?%%/g, '');
	}

	if (stripImages) {
		out = out.replace(/!\[\[[^\]]+\]\]/g, '');
		out = out.replace(/!\[[^\]]*\]\([^)]+\)/g, '');
	}

	if (stripCallouts) {
		out = out.replace(/^>\s*\[![^\]]+\][+-]?.*$/gm, '');
	}

	// Collapse trailing spaces and runs of 3+ blank lines while keeping fenced code blocks intact.
	const lines = out.split('\n');
	const cleaned: string[] = [];
	let inFence = false;
	let blankRun = 0;

	for (const line of lines) {
		if (/^\s*```/.test(line)) {
			inFence = !inFence;
			blankRun = 0;
			cleaned.push(line.trimEnd());
			continue;
		}
		if (inFence) {
			cleaned.push(line);
			continue;
		}
		const trimmedRight = line.trimEnd();
		if (trimmedRight.trim() === '') {
			blankRun += 1;
			if (blankRun <= 1) cleaned.push('');
		} else {
			blankRun = 0;
			cleaned.push(trimmedRight);
		}
	}

	return cleaned.join('\n').trim();
}

export function tokenizeQuery(query: string): string[] {
	const matches = query.toLowerCase().match(WORD_RE) ?? [];
	return [...new Set(matches.filter((w) => w.length >= 2))];
}

function normalizeLinkKey(value: string): string {
	return value
		.trim()
		.replace(/\.md$/i, '')
		.toLowerCase();
}

export function computeHopDistances(notes: VaultNoteDoc[], rootPath: string | undefined, maxHops: number): Map<string, number> {
	const dist = new Map<string, number>();
	if (!rootPath) return dist;

	const byPath = new Map<string, VaultNoteDoc>();
	const byKey = new Map<string, string>();
	for (const n of notes) {
		byPath.set(n.path, n);
		byKey.set(normalizeLinkKey(n.path), n.path);
		byKey.set(normalizeLinkKey(n.title), n.path);
	}

	const startPath = byPath.has(rootPath) ? rootPath : byKey.get(normalizeLinkKey(rootPath));
	if (!startPath) return dist;

	dist.set(startPath, 0);
	const queue: string[] = [startPath];
	let head = 0;

	while (head < queue.length) {
		const cur = queue[head++];
		if (!cur) continue;
		const d = dist.get(cur) ?? 0;
		if (d >= maxHops) continue;

		const doc = byPath.get(cur);
		if (!doc) continue;
		const targets = [...(doc.links ?? []), ...extractWikilinks(doc.content)];
		for (const rawTarget of targets) {
			const resolved = byKey.get(normalizeLinkKey(rawTarget));
			if (resolved && !dist.has(resolved)) {
				dist.set(resolved, d + 1);
				queue.push(resolved);
			}
		}
	}

	return dist;
}

export function scoreNoteRelevance(
	note: VaultNoteDoc,
	queryTerms: string[],
	hopDepth: number,
	maxMtimeMs: number,
): number {
	let graphScore = 0.25;
	if (hopDepth === 0) graphScore = 1.0;
	else if (hopDepth === 1) graphScore = 0.72;
	else if (hopDepth === 2) graphScore = 0.48;
	else if (hopDepth > 2 && hopDepth < 99) graphScore = 0.32;

	let queryScore = 0;
	if (queryTerms.length > 0) {
		const titleLow = note.title.toLowerCase();
		const bodyLow = note.content.toLowerCase();
		let hits = 0;
		let titleHits = 0;
		for (const term of queryTerms) {
			if (bodyLow.includes(term) || titleLow.includes(term)) hits += 1;
			if (titleLow.includes(term)) titleHits += 1;
		}
		queryScore = (hits / queryTerms.length) * 0.65 + (titleHits / queryTerms.length) * 0.35;
	}

	let recencyScore = 0;
	if (note.mtimeMs && maxMtimeMs > 0 && note.mtimeMs <= maxMtimeMs) {
		const ageDays = Math.max(0, (maxMtimeMs - note.mtimeMs) / 86_400_000);
		recencyScore = Math.max(0, 0.15 * (1 - Math.min(ageDays, 90) / 90));
	}

	const raw = queryTerms.length > 0 ? graphScore * 0.55 + queryScore * 0.4 + recencyScore * 0.05 : graphScore + recencyScore;
	return Math.round(raw * 1000) / 1000;
}

function truncateToTokenLimit(text: string, maxTokens: number): string {
	if (maxTokens <= 0) return '';
	if (estimateTokens(text) <= maxTokens) return text;
	const suffix = '[...truncated]';
	const lines = text.split('\n');
	const kept: string[] = [];
	for (const line of lines) {
		const candidate = [...kept, line, suffix].join('\n');
		if (estimateTokens(candidate) > maxTokens) break;
		kept.push(line);
	}
	if (kept.length === 0) {
		const approxChars = Math.max(16, (maxTokens - 8) * 3);
		return `${text.slice(0, approxChars).trimEnd()}\n${suffix}`;
	}
	kept.push(suffix);
	return kept.join('\n');
}

function formatBundleMarkdown(preset: BundlePreset, selected: SelectedNoteBundle[], query: string): string {
	if (preset === 'claude-code') {
		const parts: string[] = ['<context_bundle tool="claude-code">'];
		if (query) parts.push(`  <query>${query}</query>`);
		for (const n of selected) {
			parts.push(`  <note path="${n.path}" score="${n.score}" tokens="${n.compressedTokens}">`);
			parts.push(n.compressedContent);
			parts.push('  </note>');
		}
		parts.push('</context_bundle>');
		return parts.join('\n');
	}

	if (preset === 'cursor') {
		const parts: string[] = ['# Cursor Vault Context', ''];
		if (query) parts.push(`Focus: ${query}`, '');
		for (const n of selected) {
			parts.push(`## @vault/${n.path}`, '', n.compressedContent, '');
		}
		return parts.join('\n').trim();
	}

	const parts: string[] = [`# Prompt Context (${preset})`, ''];
	if (query) parts.push(`Task query: ${query}`, '');
	for (const n of selected) {
		parts.push(`### ${n.title} (${n.path})`, '', n.compressedContent, '');
	}
	return parts.join('\n').trim();
}

function buildMcpManifestJson(
	selected: SelectedNoteBundle[],
	effectiveBudget: number,
	totalCompressedTokens: number,
	query: string,
): string {
	return JSON.stringify(
		{
			schemaVersion: '1.0',
			generator: 'vault-context-compressor',
			query,
			tokenBudget: effectiveBudget,
			totalTokens: totalCompressedTokens,
			resources: selected.map((n) => ({
				uri: `obsidian://vault/${encodeURIComponent(n.path)}`,
				name: n.title,
				mimeType: 'text/markdown',
				score: n.score,
				hopDepth: n.hopDepth,
				tokens: n.compressedTokens,
			})),
		},
		null,
		2,
	);
}

export function buildContextBundle(input: ContextBundleInput): ContextBundleReport {
	const isPro = Boolean(input.isPro);
	const requestedPreset: BundlePreset = input.preset ?? 'claude-code';
	const requestedBudget = Math.max(256, Math.round(input.tokenBudget ?? 8000));
	const maxHops = Math.max(0, Math.min(4, Math.round(input.maxHops ?? 2)));
	const query = (input.query ?? '').trim();
	const queryTerms = tokenizeQuery(query);
	const scopeFolder = (input.scopeFolder ?? '').trim().replace(/^\/|\/$/g, '');

	const maxNotes = isPro ? PRO_MAX_NOTES : FREE_MAX_NOTES;
	const maxTokens = isPro ? PRO_MAX_TOKENS : FREE_MAX_TOKENS;

	let truncated = false;
	let proNoticeNeeded = false;

	const effectivePreset: BundlePreset =
		requestedPreset === 'mcp-resource' && !isPro ? 'claude-code' : requestedPreset;
	if (requestedPreset === 'mcp-resource' && !isPro) {
		proNoticeNeeded = true;
	}

	const effectiveBudget = Math.min(requestedBudget, maxTokens);
	if (requestedBudget > maxTokens) {
		truncated = true;
		proNoticeNeeded = true;
	}

	const scopedNotes = input.notes.filter((n) => {
		if (!scopeFolder) return true;
		const folder = (n.folder ?? '').replace(/^\/|\/$/g, '');
		return folder === scopeFolder || folder.startsWith(`${scopeFolder}/`) || n.path.startsWith(`${scopeFolder}/`);
	});

	const hopMap = computeHopDistances(scopedNotes, input.rootPath, maxHops);
	const maxMtimeMs = scopedNotes.reduce((m, n) => Math.max(m, n.mtimeMs ?? 0), 0);

	const scored = scopedNotes
		.map((note) => {
			const hopDepth = hopMap.get(note.path) ?? (input.rootPath ? 99 : 1);
			const score = scoreNoteRelevance(note, queryTerms, hopDepth, maxMtimeMs);
			return { note, hopDepth, score };
		})
		.sort((a, b) => b.score - a.score || a.hopDepth - b.hopDepth || a.note.path.localeCompare(b.note.path));

	const selectedNotes: SelectedNoteBundle[] = [];
	const excludedNotes: ExcludedNoteInfo[] = [];

	let totalRawTokens = 0;
	let totalCompressedTokens = 0;

	for (const item of scored) {
		if (selectedNotes.length >= maxNotes) {
			truncated = true;
			if (!isPro) proNoticeNeeded = true;
			excludedNotes.push({
				path: item.note.path,
				title: item.note.title,
				score: item.score,
				reason: 'cap',
			});
			continue;
		}

		const compressed = stripBoilerplate(item.note.content, {
			stripFrontmatter: input.stripFrontmatter ?? true,
			stripComments: input.stripComments ?? true,
			stripCallouts: input.stripCallouts ?? false,
			stripImages: input.stripImages ?? true,
		});
		if (!compressed) {
			excludedNotes.push({
				path: item.note.path,
				title: item.note.title,
				score: item.score,
				reason: 'empty',
			});
			continue;
		}

		const rawTok = estimateTokens(item.note.content);
		const compTok = estimateTokens(compressed);
		const remaining = effectiveBudget - totalCompressedTokens;

		if (compTok <= remaining) {
			selectedNotes.push({
				path: item.note.path,
				title: item.note.title,
				score: item.score,
				hopDepth: item.hopDepth,
				rawTokens: rawTok,
				compressedTokens: compTok,
				savedTokens: Math.max(0, rawTok - compTok),
				truncated: false,
				compressedContent: compressed,
			});
			totalRawTokens += rawTok;
			totalCompressedTokens += compTok;
		} else if (remaining >= 48) {
			const trimmedContent = truncateToTokenLimit(compressed, remaining);
			const trimmedTok = estimateTokens(trimmedContent);
			selectedNotes.push({
				path: item.note.path,
				title: item.note.title,
				score: item.score,
				hopDepth: item.hopDepth,
				rawTokens: rawTok,
				compressedTokens: trimmedTok,
				savedTokens: Math.max(0, rawTok - trimmedTok),
				truncated: true,
				compressedContent: trimmedContent,
			});
			totalRawTokens += rawTok;
			totalCompressedTokens += trimmedTok;
			truncated = true;
		} else {
			excludedNotes.push({
				path: item.note.path,
				title: item.note.title,
				score: item.score,
				reason: 'budget',
			});
			truncated = true;
		}
	}

	const savedTokens = Math.max(0, totalRawTokens - totalCompressedTokens);
	const savingsPercent =
		totalRawTokens > 0 ? Math.round((savedTokens / totalRawTokens) * 1000) / 10 : 0;
	const budgetUsedPercent =
		effectiveBudget > 0 ? Math.round((totalCompressedTokens / effectiveBudget) * 1000) / 10 : 0;

	const bundleMarkdown = formatBundleMarkdown(effectivePreset, selectedNotes, query);
	const mcpManifestJson = isPro
		? buildMcpManifestJson(selectedNotes, effectiveBudget, totalCompressedTokens, query)
		: '';

	return {
		preset: effectivePreset,
		effectiveBudget,
		candidateCount: scopedNotes.length,
		selectedNotes,
		excludedNotes,
		totalRawTokens,
		totalCompressedTokens,
		savedTokens,
		savingsPercent,
		budgetUsedPercent,
		truncated,
		proNoticeNeeded,
		bundleMarkdown,
		mcpManifestJson,
	};
}
