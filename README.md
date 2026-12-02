# Vault Context Compressor

Vault Context Compressor is a local token-budget and context-window compiler for Claude Code, Cursor, and Codex. It scores linked Obsidian notes, strips Markdown boilerplate, and exports token-capped prompt bundles with zero cloud uploads and zero telemetry.

<img src="https://raw.githubusercontent.com/theluckystrike/vault-context-compressor/HEAD/docs/vault-context-compressor.gif" alt="Vault Context Compressor cycling through link-graph relevance ranking, token savings meters, and Pro MCP preset export" width="720">

## Features

### Link-graph scoring and token-budget packing

<img src="https://raw.githubusercontent.com/theluckystrike/vault-context-compressor/HEAD/docs/context-compressor-ranking.png" alt="Vault Context Compressor modal showing KPI cards for packed notes, compressed tokens, savings percentage, and ranked context notes" width="720">

Pasting raw folders into coding assistants wastes half the context window on unrelated prose. Missing a linked architecture note forces repeated back-and-forth prompts.

Vault Context Compressor starts from your active note, walks wikilinks up to four hops out, and blends graph proximity with optional query term matching. It packs the highest-scoring notes into your exact token budget and shows a live savings breakdown before you copy.

The free MIT core compiles up to 15 linked notes and 16,000 tokens, supports Claude Code XML, Cursor `@vault`, and Codex prompt formats, and renders live `vault-context-compressor` code block summaries.

### Deterministic Markdown boilerplate trimming

<img src="https://raw.githubusercontent.com/theluckystrike/vault-context-compressor/HEAD/docs/context-boilerplate-trim.png" alt="Vault Context Compressor token savings view after stripping YAML frontmatter, comments, and image badges" width="720">

Frontmatter keys, HTML comments, Obsidian `%%comments%%`, and badge images eat thousands of tokens without helping code generation. Manual cleanup before every prompt is tedious.

The local trimmer strips configurable boilerplate layers while keeping every heading and fenced code block untouched. A deterministic local token estimator tracks raw versus compressed tokens right inside Obsidian with zero external API calls.

### Pro 200k-token windows and MCP resource presets

<img src="https://raw.githubusercontent.com/theluckystrike/vault-context-compressor/HEAD/docs/context-pro-mcp.png" alt="Vault Context Compressor Pro MCP resource JSON manifest with obsidian URIs and vault bundle export" width="720">

Large monorepos and multi-service design docs outgrow small prompt windows fast. Agent workflows also benefit from machine-readable resource manifests instead of manual copy-paste.

NoteMods Pro raises the ceiling from 15 notes and 16,000 tokens to 250 linked notes and 200,000 tokens. Pro generates MCP resource JSON manifests with `obsidian://` URIs and relevance scores, and writes both the compiled Markdown bundle and MCP manifest straight into your vault.

## Install

Install Vault Context Compressor directly from Obsidian or through BRAT while the community directory review completes.

1. Open Settings, go to Community plugins, and turn off Restricted mode if prompted.
2. Search for Vault Context Compressor, select Install, and toggle Enable.
3. For early access through BRAT, add `theluckystrike/vault-context-compressor` in BRAT settings and enable the plugin.
4. Check the [NoteMods quick install guide](https://notemods.com/install-now/) for a step-by-step walkthrough.

## Usage

Open a seed note in your vault, then run `Open vault context compressor` from the command palette or select the code icon in the left ribbon. Enter an optional focus query, choose `claude-code`, `cursor`, `codex`, or `mcp-resource`, and select `Compile bundle`.

Select `Copy bundle` to place the token-capped prompt bundle on your clipboard, or run `Copy compressed context bundle for active note` straight from the command palette without opening the modal.

You can also embed a live context summary inside any note with a fenced `vault-context-compressor` code block specifying `query:` and `budget:` lines.

## Settings

Open Settings and select Vault Context Compressor to tune default compilation behavior. Default token budget sets the target token cap (up to 16,000 on Free, 200,000 on Pro), and Max link-graph hops controls how far out from the active note the graph walker scores linked files.

Toggle Strip YAML frontmatter, Strip HTML and Obsidian comments, and Strip callout headers to control how aggressively boilerplate gets removed. Scope folder and Export folder restrict candidate scanning and set where Pro writes exported bundles and MCP JSON files.

## FAQ

### Does Vault Context Compressor send my notes to an LLM API

No. Token counting, link-graph scoring, and boilerplate stripping run 100% locally in TypeScript inside Obsidian. Your note text never leaves your device.

### Are fenced code blocks modified during compression

No. The trimmer detects fenced code blocks and preserves their indentation and blank lines verbatim while cleaning surrounding Markdown boilerplate.

### Which coding assistants work with the exported bundles

Claude Code XML (`<context_bundle>`), Cursor (`@vault/` sections), Codex Markdown prompts, and Pro MCP resource JSON manifests are built in. Any local or hosted coding agent that accepts Markdown or XML context can read the output.

### What is included in Free vs NoteMods Pro

The free MIT core handles local token estimation, boilerplate trimming, link-graph scoring, and clipboard bundles up to 15 notes and 16,000 tokens with no account required. NoteMods Pro costs $29 once (Tier 2, next $49, final $79) or $9 a month, and one sponsorship turns on Pro across every NoteMods plugin.

- [Sponsor $29 once on GitHub Sponsors](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690565) for lifetime Tier 2 Pro access.
- [Sponsor $9 a month on GitHub Sponsors](https://github.com/sponsors/theluckystrike/sponsorships?tier_id=690564) for monthly Pro access.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $9 a month or more, or $29 once. A total payment of $29 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=vault-context-compressor&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Vault Context Compressor makes no network requests. Sign in uses the GitHub device flow. Vault Context Compressor sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Vault Context Compressor sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.

## Support

Report bugs or request agent preset formats on the [Vault Context Compressor GitHub repository](https://github.com/theluckystrike/vault-context-compressor/issues). You can also browse the full [NoteMods documentation](https://notemods.com/docs/vault-context-compressor/) and starter vault templates at [notemods.com](https://notemods.com/starter-vault/).
