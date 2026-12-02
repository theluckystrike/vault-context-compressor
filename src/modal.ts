import { Modal, type App } from 'obsidian';
import type { BundlePreset, ContextBundleReport } from './engine';
import type VaultContextCompressorPlugin from './main';
import {
	isPro,
	LARGE_WINDOW_PRO_LEAD,
	MCP_PRESET_PRO_LEAD,
	proNotice,
} from './pro';

export function renderContextBundleReport(host: HTMLElement, report: ContextBundleReport): void {
	host.empty();
	host.addClass('vcc-report');

	const kpiGrid = host.createDiv({ cls: 'vcc-kpi-grid' });
	const kpis: Array<[string, string]> = [
		['Packed notes', `${report.selectedNotes.length} / ${report.candidateCount}`],
		['Compressed tokens', `${report.totalCompressedTokens} / ${report.effectiveBudget}`],
		['Tokens saved', `${report.savedTokens} (${report.savingsPercent}%)`],
		['Budget used', `${report.budgetUsedPercent}%`],
	];
	for (const [label, value] of kpis) {
		const card = kpiGrid.createDiv({ cls: 'vcc-kpi-card' });
		card.createDiv({ cls: 'vcc-kpi-label', text: label });
		card.createDiv({ cls: 'vcc-kpi-value', text: value });
	}

	if (report.proNoticeNeeded) {
		host.createDiv({
			cls: 'vcc-banner',
			text: 'Free plan caps at 15 notes and 16,000 tokens. Upgrade to Pro for 250 notes, 200,000 tokens, and MCP presets.',
		});
	}

	const list = host.createDiv({ cls: 'vcc-section' });
	list.createEl('h4', { text: 'Ranked context notes' });
	if (report.selectedNotes.length === 0) {
		list.createEl('p', {
			cls: 'vcc-empty',
			text: 'No notes matched the current scope or token budget.',
		});
	} else {
		for (const n of report.selectedNotes) {
			const row = list.createDiv({ cls: 'vcc-note-row' });
			row.createSpan({ cls: 'vcc-note-title', text: `${n.title} (hop ${n.hopDepth})` });
			row.createSpan({
				cls: 'vcc-note-meta',
				text: `score ${n.score.toFixed(2)} | ${n.compressedTokens} tok (-${n.savedTokens})`,
			});
		}
	}
}

export class VaultContextCompressorModal extends Modal {
	private plugin: VaultContextCompressorPlugin;
	private query = '';
	private preset: BundlePreset;
	private budget: number;

	constructor(app: App, plugin: VaultContextCompressorPlugin) {
		super(app);
		this.plugin = plugin;
		this.preset = plugin.settings.defaultPreset;
		this.budget = plugin.settings.defaultBudget;
	}

	async onOpen(): Promise<void> {
		await this.render();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async render(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('vcc-modal');
		contentEl.createEl('h2', { text: 'Vault context compressor' });

		const controls = contentEl.createDiv({ cls: 'vcc-controls' });
		const queryInput = controls.createEl('input', {
			type: 'text',
			placeholder: 'Focus query (for example auth middleware)',
			value: this.query,
		});
		queryInput.addEventListener('input', () => {
			this.query = queryInput.value;
		});

		const presetSelect = controls.createEl('select');
		for (const p of ['claude-code', 'cursor', 'codex', 'mcp-resource'] as BundlePreset[]) {
			const opt = presetSelect.createEl('option', { value: p, text: p });
			if (p === this.preset) opt.selected = true;
		}
		presetSelect.addEventListener('change', () => {
			this.preset = presetSelect.value as BundlePreset;
			if (this.preset === "mcp-resource" && !isPro()) { proNotice(MCP_PRESET_PRO_LEAD); }
			void this.render();
		});

		const recompileBtn = controls.createEl('button', { cls: 'mod-cta', text: 'Compile bundle' });
		recompileBtn.addEventListener('click', () => {
			void this.render();
		});

		const actions = contentEl.createDiv({ cls: 'vcc-actions' });
		const copyBtn = actions.createEl('button', { text: 'Copy bundle' });
		copyBtn.addEventListener('click', () => {
			void this.plugin.copyCompiledBundle(this.query, this.preset, this.budget);
		});

		const exportBtn = actions.createEl('button', { text: 'Export Pro MCP preset' });
		exportBtn.addEventListener('click', () => {
			void this.plugin.exportBundleToVault(this.query, this.preset, this.budget);
		});

		const report = await this.plugin.compileCurrentVault(this.query, this.preset, this.budget);
		if (report.proNoticeNeeded && !isPro()) { proNotice(LARGE_WINDOW_PRO_LEAD); }

		const body = contentEl.createDiv({ cls: 'vcc-body' });
		renderContextBundleReport(body, report);
	}
}
