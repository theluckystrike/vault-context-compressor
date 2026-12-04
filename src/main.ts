import { Notice, Plugin, TFile, normalizePath } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { WHAT_PRO_TITLE, createGitHubSponsors } from './license/github-obsidian';
import { setupHello, type HelloController } from './hello/index';
import {
	buildContextBundle,
	type BundlePreset,
	type ContextBundleReport,
	type VaultNoteDoc,
} from './engine';
import { renderContextBundleReport, VaultContextCompressorModal } from './modal';
import {
	bindPro,
	bindWhatPro,
	isPro,
	openUpgradePage,
	proNotice,
	resetPro,
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
	VAULT_BUNDLE_PRO_LEAD,
} from './pro';
import {
	DEFAULT_SETTINGS,
	normalizeSettings,
	VaultContextCompressorSettingTab,
	type VaultContextCompressorSettings,
} from './settings';
import { openWhatPro } from './what-pro';
import whatsNew from './whats-new.json';

export default class VaultContextCompressorPlugin extends Plugin {
	settings: VaultContextCompressorSettings = { ...DEFAULT_SETTINGS };
	pro: SponsorsManager | null = null;
	hello: HelloController | null = null;
	private settingTab: VaultContextCompressorSettingTab | null = null;

	async onload(): Promise<void> {
		this.hello = setupHello(this, whatsNew);
		await this.loadSettings();

		const pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		pro.init();
		this.pro = pro;
		bindPro(pro);
		bindWhatPro(() => this.openWhatPro());
		this.register(
			pro.onChange(() => {
				this.settingTab?.update();
			}),
		);

		this.settingTab = new VaultContextCompressorSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addRibbonIcon('file-code', 'Open vault context compressor', () => {
			this.openCompressorModal();
		});

		this.addCommand({
			id: 'open-context-compressor',
			name: 'Open context compiler modal',
			callback: () => this.openCompressorModal(),
		});

		this.addCommand({
			id: 'copy-compressed-bundle',
			name: 'Copy compressed context bundle for active note',
			callback: () => {
				void this.copyCompiledBundle('', this.settings.defaultPreset, this.settings.defaultBudget);
			},
		});

		this.addCommand({
			id: 'export-mcp-preset',
			name: 'Export Pro MCP context preset to vault',
			callback: () => {
				void this.exportBundleToVault('', 'mcp-resource', this.settings.defaultBudget);
			},
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: WHAT_PRO_TITLE,
			callback: () => {
				this.openWhatPro();
			},
		});

		this.registerMarkdownCodeBlockProcessor('vault-context-compressor', async (source, el) => {
			const queryMatch = /^query\s*:\s*(.+)$/im.exec(source);
			const budgetMatch = /^budget\s*:\s*(\d+)$/im.exec(source);
			const report = await this.compileCurrentVault(
				queryMatch?.[1]?.trim() ?? '',
				this.settings.defaultPreset,
				budgetMatch?.[1] ? Number(budgetMatch[1]) : this.settings.defaultBudget,
			);
			renderContextBundleReport(el, report);
		});
	}

	onunload(): void {
		resetPro();
		this.pro = null;
		this.hello = null;
	}

	openWhatPro(): void {
		openWhatPro(this.app, this.pro, this.manifest.id, this.manifest.name);
	}

	openCompressorModal(): void {
		new VaultContextCompressorModal(this.app, this).open();
	}

	async collectVaultDocs(): Promise<VaultNoteDoc[]> {
		const files = this.app.vault.getMarkdownFiles();
		const docs: VaultNoteDoc[] = [];
		for (const file of files) {
			const content = await this.app.vault.cachedRead(file);
			const cache = this.app.metadataCache.getFileCache(file);
			const links = (cache?.links ?? []).map((l) => l.link);
			const tags = (cache?.tags ?? []).map((t) => t.tag);
			docs.push({
				path: file.path,
				title: file.basename,
				content,
				folder: file.parent?.path ?? '',
				tags,
				links,
				mtimeMs: file.stat?.mtime ?? 0,
			});
		}
		return docs;
	}

	async compileCurrentVault(
		query: string,
		preset: BundlePreset,
		tokenBudget: number,
	): Promise<ContextBundleReport> {
		const docs = await this.collectVaultDocs();
		const activePath = this.app.workspace.getActiveFile()?.path;
		return buildContextBundle({
			notes: docs,
			rootPath: activePath,
			query,
			preset,
			tokenBudget,
			maxHops: this.settings.maxHops,
			scopeFolder: this.settings.scopeFolder,
			stripFrontmatter: this.settings.stripFrontmatter,
			stripComments: this.settings.stripComments,
			stripCallouts: this.settings.stripCallouts,
			isPro: isPro(),
		});
	}

	async copyCompiledBundle(query: string, preset: BundlePreset, tokenBudget: number): Promise<void> {
		const report = await this.compileCurrentVault(query, preset, tokenBudget);
		if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(report.bundleMarkdown);
		}
		new Notice(`Copied ${report.selectedNotes.length} notes (${report.totalCompressedTokens} tokens).`);
	}

	async exportBundleToVault(query: string, preset: BundlePreset, tokenBudget: number): Promise<void> {
		if (!isPro()) { proNotice(VAULT_BUNDLE_PRO_LEAD); return; }
		const report = await this.compileCurrentVault(query, preset, tokenBudget);
		const folder = normalizePath(this.settings.exportFolder || 'Context-Bundles');
		if (!this.app.vault.getAbstractFileByPath(folder)) {
			await this.app.vault.createFolder(folder);
		}
		const stamp = new Date().toISOString().slice(0, 10);
		const mdPath = normalizePath(`${folder}/bundle-${stamp}.md`);
		const jsonPath = normalizePath(`${folder}/mcp-${stamp}.json`);

		const existingMd = this.app.vault.getAbstractFileByPath(mdPath);
		if (existingMd instanceof TFile) {
			await this.app.vault.modify(existingMd, report.bundleMarkdown);
		} else {
			await this.app.vault.create(mdPath, report.bundleMarkdown);
		}

		const existingJson = this.app.vault.getAbstractFileByPath(jsonPath);
		if (existingJson instanceof TFile) {
			await this.app.vault.modify(existingJson, report.mcpManifestJson);
		} else {
			await this.app.vault.create(jsonPath, report.mcpManifestJson);
		}

		new Notice(`Exported context bundle and MCP manifest to ${folder}.`);
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<VaultContextCompressorSettings> | null;
		this.settings = normalizeSettings(raw);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
