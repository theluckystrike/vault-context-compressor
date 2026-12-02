import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: WhatProFeature[] = [
	{
		id: 'large-context-window',
		line: 'Compile up to 200,000 tokens across 250 linked notes instead of the 16,000-token and 15-note free cap.',
		gate: {
			file: 'src/modal.ts',
			text: 'if (report.proNoticeNeeded && !isPro()) { proNotice(LARGE_WINDOW_PRO_LEAD); }',
		},
	},
	{
		id: 'mcp-resource-presets',
		line: 'Generate MCP resource JSON manifests with obsidian:// URIs and relevance scores for agent tooling.',
		gate: {
			file: 'src/modal.ts',
			text: 'if (this.preset === "mcp-resource" && !isPro()) { proNotice(MCP_PRESET_PRO_LEAD); }',
		},
	},
	{
		id: 'vault-bundle-export',
		line: 'Write compiled prompt bundles and MCP JSON manifests straight into your vault export folder.',
		gate: {
			file: 'src/main.ts',
			text: 'if (!isPro()) { proNotice(VAULT_BUNDLE_PRO_LEAD); return; }',
		},
	},
];
