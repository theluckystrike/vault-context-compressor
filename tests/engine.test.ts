import { describe, expect, it } from 'vitest';
import {
	buildContextBundle,
	computeHopDistances,
	estimateTokens,
	extractWikilinks,
	FREE_MAX_NOTES,
	FREE_MAX_TOKENS,
	scoreNoteRelevance,
	stripBoilerplate,
	tokenizeQuery,
	type VaultNoteDoc,
} from '../src/engine';

describe('vault-context-compressor engine', () => {
	it('estimates tokens deterministically for empty, prose, and code inputs', () => {
		expect(estimateTokens('')).toBe(0);
		expect(estimateTokens('   ')).toBe(0);
		const prose = estimateTokens('Hello world from Obsidian vault notes.');
		const code = estimateTokens('export function sum(a: number, b: number): number { return a + b; }');
		expect(prose).toBeGreaterThan(5);
		expect(code).toBeGreaterThan(prose);
	});

	it('extracts deduplicated wikilink targets with aliases and headings', () => {
		const md = 'Links to [[Auth-Service]], [[Auth-Service|Auth]], and [[DB-Schema#Tables]].';
		expect(extractWikilinks(md)).toEqual(['Auth-Service', 'DB-Schema']);
	});

	it('strips YAML frontmatter, HTML comments, Obsidian comments, and images while keeping code', () => {
		const md = [
			'---',
			'title: Spec',
			'tags: [arch]',
			'---',
			'# Spec',
			'<!-- secret comment -->',
			'%% obsidian note %%',
			'![[diagram.png]]',
			'![badge](https://example.com/a.svg)',
			'',
			'',
			'',
			'```ts',
			'const x = 1;',
			'',
			'const y = 2;',
			'```',
		].join('\n');
		const cleaned = stripBoilerplate(md);
		expect(cleaned).not.toContain('title: Spec');
		expect(cleaned).not.toContain('secret comment');
		expect(cleaned).not.toContain('obsidian note');
		expect(cleaned).not.toContain('diagram.png');
		expect(cleaned).toContain('# Spec');
		expect(cleaned).toContain('const x = 1;\n\nconst y = 2;');
	});

	it('optionally strips callout headers when stripCallouts is enabled', () => {
		const md = '> [!note]+ Architecture\n> Core logic stays here.';
		expect(stripBoilerplate(md, { stripCallouts: true })).toBe('> Core logic stays here.');
		expect(stripBoilerplate(md, { stripCallouts: false })).toContain('[!note]+');
	});

	it('tokenizes focus queries into deduplicated lowercase terms', () => {
		expect(tokenizeQuery('JWT auth, Auth! a x')).toEqual(['jwt', 'auth']);
	});

	it('computes BFS link-graph hop distances from a root note', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'A.md', title: 'A', content: 'See [[B]]' },
			{ path: 'B.md', title: 'B', content: 'See [[C]]' },
			{ path: 'C.md', title: 'C', content: 'Leaf' },
			{ path: 'D.md', title: 'D', content: 'Unconnected' },
		];
		const dist = computeHopDistances(notes, 'A.md', 2);
		expect(dist.get('A.md')).toBe(0);
		expect(dist.get('B.md')).toBe(1);
		expect(dist.get('C.md')).toBe(2);
		expect(dist.has('D.md')).toBe(false);
	});

	it('scores closer linked notes and query matches higher', () => {
		const rootDoc: VaultNoteDoc = { path: 'Auth.md', title: 'Auth', content: 'JWT token validation', mtimeMs: 1000 };
		const farDoc: VaultNoteDoc = { path: 'Misc.md', title: 'Misc', content: 'Grocery list', mtimeMs: 1000 };
		const sRoot = scoreNoteRelevance(rootDoc, ['jwt', 'auth'], 0, 1000);
		const sFar = scoreNoteRelevance(farDoc, ['jwt', 'auth'], 99, 1000);
		expect(sRoot).toBeGreaterThan(sFar);
	});

	it('packs highest-scoring notes into Claude Code XML format', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'Arch/Root.md', title: 'Root', content: '---\nid: 1\n---\n# Root\nLinks [[Child]] for auth.' },
			{ path: 'Arch/Child.md', title: 'Child', content: '# Child\nHandles JWT auth middleware.' },
		];
		const report = buildContextBundle({
			notes,
			rootPath: 'Arch/Root.md',
			query: 'jwt auth',
			preset: 'claude-code',
			tokenBudget: 4000,
			isPro: false,
		});
		expect(report.selectedNotes.length).toBe(2);
		expect(report.selectedNotes[0]?.path).toBe('Arch/Root.md');
		expect(report.bundleMarkdown).toContain('<context_bundle tool="claude-code">');
		expect(report.bundleMarkdown).toContain('<query>jwt auth</query>');
		expect(report.savedTokens).toBeGreaterThan(0);
	});

	it('formats Cursor @vault and Codex prompt presets cleanly', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'Specs/API.md', title: 'API', content: '# API\nEndpoints list.' },
		];
		const cursorRep = buildContextBundle({ notes, preset: 'cursor', query: 'endpoints', tokenBudget: 2000 });
		expect(cursorRep.bundleMarkdown).toContain('## @vault/Specs/API.md');
		const codexRep = buildContextBundle({ notes, preset: 'codex', query: 'endpoints', tokenBudget: 2000 });
		expect(codexRep.bundleMarkdown).toContain('# Prompt Context (codex)');
	});

	it('truncates oversized note or marks excluded notes when budget is tight', () => {
		const bigBody = Array.from({ length: 120 }, (_, i) => `Line ${i}: detailed specification content for testing token budget packing.`).join('\n');
		const notes: VaultNoteDoc[] = [
			{ path: 'Big.md', title: 'Big', content: bigBody },
			{ path: 'Second.md', title: 'Second', content: Array.from({ length: 15 }, (_, i) => `Secondary specification section ${i} with enough tokens to exceed remaining budget.`).join(' ') },
		];
		const report = buildContextBundle({ notes, rootPath: 'Big.md', tokenBudget: 256, isPro: false });
		expect(report.truncated).toBe(true);
		expect(report.totalCompressedTokens).toBeLessThanOrEqual(256);
		expect(report.selectedNotes[0]?.truncated).toBe(true);
		expect(report.excludedNotes.some((e) => e.reason === 'budget')).toBe(true);
	});

	it('filters candidate notes by scopeFolder', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'Arch/A.md', title: 'A', folder: 'Arch', content: 'In scope' },
			{ path: 'Daily/B.md', title: 'B', folder: 'Daily', content: 'Out of scope' },
		];
		const report = buildContextBundle({ notes, scopeFolder: 'Arch', tokenBudget: 2000 });
		expect(report.candidateCount).toBe(1);
		expect(report.selectedNotes[0]?.path).toBe('Arch/A.md');
	});

	it('skips notes that become empty after boilerplate stripping', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'Empty.md', title: 'Empty', content: '---\ntags: [draft]\n---\n<!-- only comment -->' },
		];
		const report = buildContextBundle({ notes, tokenBudget: 2000 });
		expect(report.selectedNotes.length).toBe(0);
		expect(report.excludedNotes[0]?.reason).toBe('empty');
	});

	it('enforces Free caps on note count, token budget, and MCP preset', () => {
		const notes: VaultNoteDoc[] = Array.from({ length: FREE_MAX_NOTES + 4 }, (_, i) => ({
			path: `Notes/N${String(i).padStart(2, '0')}.md`,
			title: `N${i}`,
			content: `Note ${i} body text.`,
		}));
		const report = buildContextBundle({
			notes,
			preset: 'mcp-resource',
			tokenBudget: 50000,
			isPro: false,
		});
		expect(report.effectiveBudget).toBe(FREE_MAX_TOKENS);
		expect(report.preset).toBe('claude-code');
		expect(report.selectedNotes.length).toBe(FREE_MAX_NOTES);
		expect(report.truncated).toBe(true);
		expect(report.proNoticeNeeded).toBe(true);
		expect(report.mcpManifestJson).toBe('');
	});

	it('emits valid Pro MCP resource JSON manifest and allows 200k budgets', () => {
		const notes: VaultNoteDoc[] = [
			{ path: 'Arch/Gateway.md', title: 'Gateway', content: '# Gateway\nRoutes API traffic.' },
		];
		const report = buildContextBundle({
			notes,
			rootPath: 'Arch/Gateway.md',
			query: 'API traffic',
			preset: 'mcp-resource',
			tokenBudget: 120000,
			isPro: true,
		});
		expect(report.effectiveBudget).toBe(120000);
		expect(report.preset).toBe('mcp-resource');
		const manifest = JSON.parse(report.mcpManifestJson) as {
			generator: string;
			resources: Array<{ uri: string; name: string }>;
		};
		expect(manifest.generator).toBe('vault-context-compressor');
		expect(manifest.resources[0]?.uri).toBe('obsidian://vault/Arch%2FGateway.md');
	});

	it('handles empty vault without division by zero', () => {
		const report = buildContextBundle({ notes: [], tokenBudget: 4000 });
		expect(report.selectedNotes).toEqual([]);
		expect(report.savingsPercent).toBe(0);
		expect(report.budgetUsedPercent).toBe(0);
	});
});
