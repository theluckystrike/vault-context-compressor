import { PluginSettingTab, type App, type Setting, type SettingDefinitionItem } from 'obsidian';
import { helloSettingItems } from './hello/settings';
import {
	proNoticeKind,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import { FREE_MAX_TOKENS, PRO_MAX_TOKENS, type BundlePreset } from './engine';
import type VaultContextCompressorPlugin from './main';
import { PLUGIN_ID, PRO_UI } from './pro';

export interface VaultContextCompressorSettings {
	defaultBudget: number;
	defaultPreset: BundlePreset;
	maxHops: number;
	stripFrontmatter: boolean;
	stripComments: boolean;
	stripCallouts: boolean;
	scopeFolder: string;
	exportFolder: string;
}

export const DEFAULT_SETTINGS: VaultContextCompressorSettings = {
	defaultBudget: 12000,
	defaultPreset: 'claude-code',
	maxHops: 2,
	stripFrontmatter: true,
	stripComments: true,
	stripCallouts: false,
	scopeFolder: '',
	exportFolder: 'Context-Bundles',
};

const VALID_PRESETS: BundlePreset[] = ['claude-code', 'cursor', 'codex', 'mcp-resource'];

export function normalizeSettings(
	raw: Partial<VaultContextCompressorSettings> | null | undefined,
): VaultContextCompressorSettings {
	const rawBudget = Number(raw?.defaultBudget);
	const defaultBudget = Number.isFinite(rawBudget)
		? Math.max(512, Math.min(PRO_MAX_TOKENS, Math.round(rawBudget)))
		: DEFAULT_SETTINGS.defaultBudget;

	const rawHops = Number(raw?.maxHops);
	const maxHops = Number.isFinite(rawHops)
		? Math.max(0, Math.min(4, Math.round(rawHops)))
		: DEFAULT_SETTINGS.maxHops;

	const preset = VALID_PRESETS.includes(raw?.defaultPreset as BundlePreset)
		? (raw?.defaultPreset as BundlePreset)
		: DEFAULT_SETTINGS.defaultPreset;

	const pickStr = (v: unknown, fallback: string): string =>
		typeof v === 'string' && v.trim() ? v.trim() : fallback;

	return {
		defaultBudget,
		defaultPreset: preset,
		maxHops,
		stripFrontmatter: typeof raw?.stripFrontmatter === 'boolean' ? raw.stripFrontmatter : true,
		stripComments: typeof raw?.stripComments === 'boolean' ? raw.stripComments : true,
		stripCallouts: typeof raw?.stripCallouts === 'boolean' ? raw.stripCallouts : false,
		scopeFolder: typeof raw?.scopeFolder === 'string' ? raw.scopeFolder.trim() : '',
		exportFolder: pickStr(raw?.exportFolder, DEFAULT_SETTINGS.exportFolder),
	};
}

export class VaultContextCompressorSettingTab extends PluginSettingTab {
	private plugin: VaultContextCompressorPlugin;

	constructor(app: App, plugin: VaultContextCompressorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				name: 'Context compiler defaults',
				items: [
					{
						name: 'Default token budget',
						desc: `Target token ceiling (up to ${FREE_MAX_TOKENS} on Free, ${PRO_MAX_TOKENS} on Pro).`,
						control: { type: 'text', key: 'defaultBudget', placeholder: '12000' },
					},
					{
						name: 'Max link-graph hops',
						desc: 'How many wikilink hops from the active note to score (0 to 4).',
						control: { type: 'text', key: 'maxHops', placeholder: '2' },
					},
					{
						name: 'Strip YAML frontmatter',
						desc: 'Remove frontmatter blocks before counting tokens and bundling.',
						control: { type: 'toggle', key: 'stripFrontmatter' },
					},
					{
						name: 'Strip HTML and Obsidian comments',
						desc: 'Remove HTML comments and Obsidian %%comment%% blocks.',
						control: { type: 'toggle', key: 'stripComments' },
					},
					{
						name: 'Strip callout headers',
						desc: 'Remove callout syntax wrappers while keeping inner note text.',
						control: { type: 'toggle', key: 'stripCallouts' },
					},
					{
						name: 'Scope folder',
						desc: 'Optional vault folder to restrict candidate notes.',
						control: { type: 'text', key: 'scopeFolder', placeholder: 'Architecture' },
					},
					{
						name: 'Export folder',
						desc: 'Vault folder where Pro writes prompt bundles and MCP JSON manifests.',
						control: { type: 'text', key: 'exportFolder', placeholder: 'Context-Bundles' },
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		const val = (this.plugin.settings as unknown as Record<string, unknown>)[key];
		if (key === 'defaultBudget' || key === 'maxHops') {
			return typeof val === 'number' ? String(val) : '';
		}
		return val;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const next: Record<string, unknown> = { ...this.plugin.settings, [key]: value };
		this.plugin.settings = normalizeSettings(next);
		await this.plugin.saveSettings();
	}
}
