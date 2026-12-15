/**
 * Helpers for writing Muse CLI settings through `settings/writeMany`.
 *
 * Verified on muse 1.4.28: the CLI refuses `model` on its own ("settings
 * `model` is not writable as given"); it accepts it only in the same
 * writeMany call as `provider`, because a model id is only meaningful for one
 * provider.
 */
export interface SettingsEdit {
  keyPath: string;
  value: string | boolean | null;
}

/** Adds the `provider` edit a `model` edit needs, unless the caller already sends one. */
export function withProvider(edits: SettingsEdit[], provider: string | null | undefined): SettingsEdit[] {
  const hasModel = edits.some((e) => e.keyPath === 'model' && e.value !== null);
  if (!hasModel || edits.some((e) => e.keyPath === 'provider')) return edits;
  return [{ keyPath: 'provider', value: provider || 'meta' }, ...edits];
}

/** Browser MCP (https://browsermcp.io/), installed by default in the user scope. */
export const BROWSER_MCP = {
  name: 'browsermcp',
  // `npx` is a .cmd shim on Windows; start it through cmd so the MCP host can spawn it.
  config: { type: 'stdio', command: 'cmd', args: ['/c', 'npx', '-y', '@browsermcp/mcp@latest'], mode: 'optional' } as Record<string, unknown>,
};
