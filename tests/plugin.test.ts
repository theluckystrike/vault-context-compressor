import { describe, expect, it, vi } from 'vitest';
import { App, type PluginManifest } from 'obsidian';
import VaultContextCompressorPlugin from '../src/main';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import { ONE_TIME_SPONSOR_URL, MONTHLY_SPONSOR_URL, PRO_UI } from '../src/pro';
import { renderContextBundleReport } from '../src/modal';
import { buildContextBundle, PRO_MAX_TOKENS } from '../src/engine';

const MANIFEST: PluginManifest = {
	id: 'vault-context-compressor',
	name: 'Vault Context Compressor',
	version: '1.0.0',
	minAppVersion: '1.13.4',
	description: 'Local token-budget and context-window compiler',
	author: 'Michael Lip',
	isDesktopOnly: false,
};

describe('vault-context-compressor plugin lifecycle and UI', () => {
	it('normalizes settings within valid bounds', () => {
		const norm = normalizeSettings({
			defaultBudget: 999999,
			maxHops: 9,
			scopeFolder: '  Arch  ',
		});
		expect(norm.defaultBudget).toBe(PRO_MAX_TOKENS);
		expect(norm.maxHops).toBe(4);
		expect(norm.scopeFolder).toBe('Arch');
		expect(norm.exportFolder).toBe(DEFAULT_SETTINGS.exportFolder);
	});

	it('exposes native GitHub Sponsors tier URLs and Tier 2 pricing copy', () => {
		expect(ONE_TIME_SPONSOR_URL).toBe(
			'https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565',
		);
		expect(MONTHLY_SPONSOR_URL).toBe(
			'https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690564',
		);
		expect(PRO_UI.priceText).toContain('$29 once (Tier 2, next $49, final $79) or $9 a month');
	});

	it('loads and unloads cleanly with commands and code block processor registered', async () => {
		const app = new App();
		const plugin = new VaultContextCompressorPlugin(app, MANIFEST);
		const cmdSpy = vi.spyOn(plugin, 'addCommand');
		const cbSpy = vi.spyOn(plugin, 'registerMarkdownCodeBlockProcessor');
		await plugin.onload();
		expect(cmdSpy).toHaveBeenCalled();
		expect(cbSpy).toHaveBeenCalledWith('vault-context-compressor', expect.any(Function));
		plugin.onunload();
		expect(plugin.pro).toBeNull();
	});

	it('renders KPI cards and ranked note rows into the DOM', () => {
		const report = buildContextBundle({
			notes: [
				{ path: 'Arch/API.md', title: 'API', content: '---\ntags: [a]\n---\n# API\nRoutes.' },
				{ path: 'Arch/DB.md', title: 'DB', content: '# DB\nPostgres schema.' },
			],
			rootPath: 'Arch/API.md',
			tokenBudget: 4000,
		});
		const host = document.createElement('div');
		renderContextBundleReport(host, report);
		expect(host.querySelectorAll('.vcc-kpi-card').length).toBe(4);
		expect(host.querySelectorAll('.vcc-note-row').length).toBe(2);
	});

	it('renders empty state when no notes are selected', () => {
		const report = buildContextBundle({ notes: [], tokenBudget: 4000 });
		const host = document.createElement('div');
		renderContextBundleReport(host, report);
		expect(host.querySelector('.vcc-empty')).not.toBeNull();
	});
});
