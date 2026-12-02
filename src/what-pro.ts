import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import { buildContextBundle, type VaultNoteDoc } from './engine';
import { PRO_UI, SPONSORS } from './pro';
import { PRO_FEATURES } from './pro-features';

const SAMPLE_DOCS: VaultNoteDoc[] = [
	{
		path: 'Architecture/API-Gateway.md',
		title: 'API Gateway',
		content: '---\ntags: [arch]\n---\n# API Gateway\nUses [[Auth-Middleware]] for JWT verification.',
		links: ['Auth-Middleware'],
	},
	{
		path: 'Architecture/Auth-Middleware.md',
		title: 'Auth Middleware',
		content: '<!-- internal -->\n# Auth Middleware\nValidates bearer tokens and rate limits.',
	},
];

function demoText(el: HTMLElement, label: string, body: string): void {
	el.createEl('p', { text: label, cls: 'setting-item-description' });
	el.createEl('pre', { text: body });
}

const DEMOS: Record<string, WhatProDemoFeature['demo']> = {
	'large-context-window': (el) => {
		demoText(
			el,
			'Pack long architecture specs and multi-hop note graphs into 200k-token coding windows.',
			'Free cap: 15 notes / 16,000 tokens | Pro cap: 250 notes / 200,000 tokens',
		);
	},
	'mcp-resource-presets': (el) => {
		const report = buildContextBundle({
			notes: SAMPLE_DOCS,
			rootPath: 'Architecture/API-Gateway.md',
			query: 'JWT auth',
			preset: 'mcp-resource',
			tokenBudget: 32000,
			isPro: true,
		});
		demoText(el, 'MCP resource JSON manifest emitted alongside the prompt bundle.', report.mcpManifestJson);
	},
	'vault-bundle-export': (el) => {
		const report = buildContextBundle({
			notes: SAMPLE_DOCS,
			rootPath: 'Architecture/API-Gateway.md',
			query: 'JWT auth',
			preset: 'claude-code',
			tokenBudget: 32000,
			isPro: true,
		});
		demoText(el, 'Compiled Claude Code XML bundle saved straight to your vault.', report.bundleMarkdown);
	},
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo: DEMOS[f.id] ?? ((el: HTMLElement) => void el.createEl('p', { text: f.line })),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{
			pluginId,
			pluginName,
			features: whatProFeatures(),
			priceText: PRO_UI.priceText,
		},
		SPONSORS,
	);
}
