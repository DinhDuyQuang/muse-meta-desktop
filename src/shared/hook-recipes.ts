/**
 * Curated Hook Recipes (EXT-03) and pure config-merge helpers.
 * No Node built-ins (imported by renderer, main, and unit tests).
 */

export type HookEvent = 'PreToolUse' | 'PostToolUse' | 'Stop' | 'SessionStart';

export interface HookRecipe {
  id: string;
  name: string;
  description: string;
  event: HookEvent;
  matcher?: string;
  command: string;
  permissions: string[];
  riskNote: string;
  defaultScope: 'user';
}

export const HOOK_RECIPES: HookRecipe[] = [
  {
    id: 'format-on-edit',
    name: 'Format code sau khi sửa file',
    description: 'Chạy Prettier trên file vừa được ghi hoặc chỉnh sửa bởi Muse.',
    event: 'PostToolUse',
    matcher: 'Write|Edit',
    command: 'npx prettier --write "$MUSE_TOOL_FILE"',
    permissions: [
      'Chạy lệnh shell `npx prettier --write` sau mỗi lần Muse gọi Write hoặc Edit.',
      'Có thể sửa trực tiếp nội dung file vừa tạo/sửa trong workspace.',
    ],
    riskNote: 'Chỉ bật nếu dự án đã cấu hình Prettier hoặc bạn tin tưởng gói Prettier trong PATH.',
    defaultScope: 'user',
  },
  {
    id: 'lint-check',
    name: 'Kiểm tra lint sau khi sửa',
    description: 'Chạy `npm run lint --if-present` để phát hiện lỗi cú pháp sớm.',
    event: 'PostToolUse',
    matcher: 'Write|Edit',
    command: 'npm run lint --if-present',
    permissions: [
      'Chạy script `lint` trong `package.json` của dự án với quyền tài khoản hiện tại.',
    ],
    riskNote: 'Hook cấp dự án đọc script từ `package.json` — chỉ dùng với repository bạn tin tưởng.',
    defaultScope: 'user',
  },
  {
    id: 'notify-on-stop',
    name: 'Thông báo khi lượt chạy kết thúc',
    description: 'Ghi log thời điểm kết thúc lượt vào file trạng thái cục bộ.',
    event: 'Stop',
    command: 'node -e "process.stdout.write(\'Muse turn completed\\n\')"',
    permissions: [
      'Chạy lệnh Node ngắn mỗi khi Muse kết thúc một lượt trả lời.',
    ],
    riskNote: 'Lệnh nhẹ, không ghi ra mạng.',
    defaultScope: 'user',
  },
  {
    id: 'git-push-guard',
    name: 'Nhắc kiểm tra trước lệnh Git nguy hiểm',
    description: 'In cảnh báo nhắc lại khi Muse chuẩn bị gọi công cụ Bash.',
    event: 'PreToolUse',
    matcher: 'Bash',
    command: 'node -e "process.stdout.write(\'[hook] Kiem tra ky lenh shell truoc khi chay\\n\')"',
    permissions: [
      'Chạy trước mỗi lần Muse gọi công cụ Bash/shell.',
    ],
    riskNote: 'Chạy với quyền người dùng hiện tại trước mỗi lệnh shell.',
    defaultScope: 'user',
  },
];

export interface InstalledRecipeHook {
  recipeId: string;
  event: string;
  matcher?: string;
  command: string;
  enabled: boolean;
}

function cloneHooksDoc(currentHooks: unknown): Record<string, unknown> {
  if (!currentHooks || typeof currentHooks !== 'object' || Array.isArray(currentHooks)) return {};
  return JSON.parse(JSON.stringify(currentHooks)) as Record<string, unknown>;
}

const RECIPE_PREFIX = 'recipe:';

function recipeTag(id: string): string {
  return `${RECIPE_PREFIX}${id}`;
}

function buildEntry(recipe: HookRecipe, enabled: boolean): Record<string, unknown> {
  const handler = {
    id: recipeTag(recipe.id),
    type: 'command',
    command: recipe.command,
    enabled,
  };
  if (recipe.matcher) {
    return {
      id: recipeTag(recipe.id),
      matcher: recipe.matcher,
      enabled,
      hooks: [handler],
    };
  }
  return handler;
}

/**
 * Purely merges a recipe into `hooks` config without clobbering unrelated
 * events or custom user hooks. Updating an already-installed recipe replaces
 * its entry in-place.
 */
export function mergeHookRecipe(currentHooks: unknown, recipe: HookRecipe, enabled = true): Record<string, unknown> {
  const doc = cloneHooksDoc(currentHooks);
  const existing = Array.isArray(doc[recipe.event]) ? ([...(doc[recipe.event] as unknown[])] as Array<Record<string, unknown>>) : [];
  const tag = recipeTag(recipe.id);
  const entry = buildEntry(recipe, enabled);
  const idx = existing.findIndex((h) => h && typeof h === 'object' && h.id === tag);
  if (idx >= 0) existing[idx] = entry;
  else existing.push(entry);
  doc[recipe.event] = existing;
  return doc;
}

export function toggleHookRecipe(currentHooks: unknown, recipeId: string, enabled: boolean): Record<string, unknown> {
  const doc = cloneHooksDoc(currentHooks);
  const tag = recipeTag(recipeId);
  for (const val of Object.values(doc)) {
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (obj.id === tag) {
        obj.enabled = enabled;
        if (Array.isArray(obj.hooks)) {
          for (const sub of obj.hooks) {
            if (sub && typeof sub === 'object') (sub as Record<string, unknown>).enabled = enabled;
          }
        }
      }
    }
  }
  return doc;
}

export function removeHookRecipe(currentHooks: unknown, recipeId: string): Record<string, unknown> {
  const doc = cloneHooksDoc(currentHooks);
  const tag = recipeTag(recipeId);
  for (const [event, val] of Object.entries(doc)) {
    if (!Array.isArray(val)) continue;
    const filtered = val.filter((item) => !(item && typeof item === 'object' && (item as Record<string, unknown>).id === tag));
    if (filtered.length === 0) delete doc[event];
    else doc[event] = filtered;
  }
  return doc;
}

export function listInstalledRecipes(currentHooks: unknown): InstalledRecipeHook[] {
  if (!currentHooks || typeof currentHooks !== 'object' || Array.isArray(currentHooks)) return [];
  const out: InstalledRecipeHook[] = [];
  for (const [event, val] of Object.entries(currentHooks as Record<string, unknown>)) {
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id !== 'string' || !obj.id.startsWith(RECIPE_PREFIX)) continue;
      const recipeId = obj.id.slice(RECIPE_PREFIX.length);
      let command = typeof obj.command === 'string' ? obj.command : '';
      let enabled = obj.enabled !== false;
      if (!command && Array.isArray(obj.hooks) && obj.hooks[0] && typeof obj.hooks[0] === 'object') {
        const sub = obj.hooks[0] as Record<string, unknown>;
        if (typeof sub.command === 'string') command = sub.command;
        if (sub.enabled === false) enabled = false;
      }
      out.push({
        recipeId,
        event,
        matcher: typeof obj.matcher === 'string' ? obj.matcher : undefined,
        command,
        enabled,
      });
    }
  }
  return out;
}
