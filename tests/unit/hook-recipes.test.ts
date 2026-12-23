import { describe, expect, it } from 'vitest';
import {
  HOOK_RECIPES,
  listInstalledRecipes,
  mergeHookRecipe,
  removeHookRecipe,
  toggleHookRecipe,
} from '../../src/shared/hook-recipes';

describe('hook-recipes (EXT-03)', () => {
  const fmt = HOOK_RECIPES.find((r) => r.id === 'format-on-edit')!;
  const notify = HOOK_RECIPES.find((r) => r.id === 'notify-on-stop')!;

  it('merges a recipe while preserving existing unrelated events and custom hooks', () => {
    const initial = {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo custom' }] }],
      PostToolUse: [{ id: 'custom-post', type: 'command', command: 'echo keep' }],
    };

    const merged = mergeHookRecipe(initial, fmt, true);
    expect((merged.PreToolUse as unknown[]).length).toBe(1);
    expect((merged.PostToolUse as unknown[]).length).toBe(2);

    // Re-installing the same recipe updates in-place instead of duplicating
    const again = mergeHookRecipe(merged, fmt, false);
    expect((again.PostToolUse as unknown[]).length).toBe(2);
    const installed = listInstalledRecipes(again);
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({ recipeId: 'format-on-edit', event: 'PostToolUse', enabled: false });
  });

  it('toggles and removes recipe hooks without touching custom hooks', () => {
    let hooks = mergeHookRecipe({ Stop: [{ type: 'command', command: 'echo custom-stop' }] }, notify, true);
    hooks = toggleHookRecipe(hooks, 'notify-on-stop', false);
    expect(listInstalledRecipes(hooks)[0].enabled).toBe(false);

    hooks = toggleHookRecipe(hooks, 'notify-on-stop', true);
    expect(listInstalledRecipes(hooks)[0].enabled).toBe(true);

    hooks = removeHookRecipe(hooks, 'notify-on-stop');
    expect(listInstalledRecipes(hooks)).toHaveLength(0);
    expect((hooks.Stop as unknown[]).length).toBe(1);
  });
});
