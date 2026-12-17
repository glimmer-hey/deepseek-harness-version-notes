# Version Notes

An always-on version chip beside the sidebar brand. Click it to read the release notes of the **running** version — no need to open GitHub or wait for an update prompt.

## What it does

- Shows the current version tail, e.g. `rc.4`; the tooltip carries the full version.
- Opens an overlay with title, pre-release/stable tag, publish date, and notes rendered as headings and bullets, with inline code in monospace.
- Notes come from the deepseek-ai/deepseek-harness GitHub releases, matched by version suffix rather than a hard-coded tag prefix.
- "Open in browser" jumps to that release page for the full formatting and links.

## Install

Search "version notes" or `deepseek-harness-version-notes` in the plugin market, or install straight from the repository URL.

## Rules

- Always visible; it does not depend on a pending update.
- The version is read from the desktop user agent (app name/version), falling back to a scan of page globals.

## Known limits

- The overlay fetches the GitHub API from the renderer; restricted networks or rate limits surface an error and the release link.
- The chip is injected as a native node into the brand row, so a host change to that row's DOM needs a matching update here.
- Only theme-adaptive styling via host CSS variables; no standalone theme.

## License

MIT
