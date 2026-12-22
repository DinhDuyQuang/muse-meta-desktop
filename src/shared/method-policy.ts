/**
 * Classification of every MSP method the desktop app is allowed to call.
 *
 * The main process enforces this table: a method that is not listed is
 * rejected, and every class other than `read` must carry `userGesture: true`
 * (set only inside click/submit handlers). This keeps background code from
 * ever calling something that could cost usage or change configuration.
 */
export type MethodClass =
  /** Reads only. No model call, no durable write. */
  | 'read'
  /** Writes to the session log (durable record) but makes no model call. */
  | 'session'
  /** Writes the user's Muse CLI configuration / credentials / installed extensions. */
  | 'config-write'
  /** May trigger model calls (counts against usage). */
  | 'model-usage'
  /** Runs a local process (user shell). */
  | 'local-exec';

export const METHOD_POLICY: Record<string, MethodClass> = {
  // --- read ---------------------------------------------------------------
  'usage/read': 'read',
  // Asks the provider for the account's current allowance (no model turn, no session needed).
  'usage/refresh': 'read',
  'task/readTail': 'read',
  'subagent/list': 'read',
  'account/read': 'read',
  'session/list': 'read',
  'session/read': 'read',
  'model/list': 'read',
  'settings/read': 'read',
  'settings/readSchema': 'read',
  'permissionProfile/list': 'read',
  'mcpServer/list': 'read',
  'skill/list': 'read',
  'hook/list': 'read',
  'plugin/list': 'read',
  'task/list': 'read',
  'approval/listPending': 'read',
  'view/page': 'read',
  'view/subscribe': 'read',
  'view/unsubscribe': 'read',
  'item/readOutput': 'read',
  'worktree/list': 'read',
  // CLI 1.5.x: bundled skill packages of a loaded session (needs the `bundledSkills` grant).
  'bundledSkills/list': 'read',
  'bundledSkills/readFile': 'read',
  // CLI 1.5.x: configured plugin marketplaces and what they offer (a query).
  'plugin/marketplaceList': 'read',

  // --- session (durable session record, no model call) ---------------------
  'session/start': 'session',
  'session/resume': 'session',
  'session/fork': 'session',
  'session/sideChat': 'session',
  'session/rename': 'session',
  'session/setModel': 'session',
  'session/setReasoningEffort': 'session',
  'session/setApprovalMode': 'session',
  'session/setPermissionProfile': 'session',
  // CLI 1.5.x: per-session developer text (journaled, applies from the next turn).
  'session/setDeveloperPrompt': 'session',
  // CLI 1.5.x: per-session model fallback policy.
  'session/setModelFallback': 'session',
  // CLI 1.5.x: rescans the session's skill sources (commandId-idempotent, skill-write ledger).
  'skill/reload': 'session',
  'turn/interrupt': 'session',
  'turn/cancel': 'session',
  'turn/unqueue': 'session',
  'approval/decide': 'session',
  'userInput/cancel': 'session',
  'userInput/interrupt': 'session',
  'task/stop': 'session',
  'task/stopAll': 'session',
  'task/background': 'session',
  'goal/clear': 'session',
  'goal/pause': 'session',
  'recap/cancel': 'session',
  'workflow/cancel': 'session',
  'workflow/pause': 'session',
  'subagent/interrupt': 'session',
  'subagent/stop': 'session',
  'subagent/close': 'session',
  // One chunk of a user-attached video into the session's video store. No
  // model call: the model only sees the video through a user-sent turn/start.
  'media/upload': 'session',

  // --- config-write -------------------------------------------------------
  'settings/writeValue': 'config-write',
  'settings/writeMany': 'config-write',
  'skill/setActivation': 'config-write',
  'account/loginStart': 'config-write',
  'account/loginCancel': 'config-write',
  'account/logout': 'config-write',
  'feedback/submit': 'config-write',

  // --- model-usage --------------------------------------------------------
  'turn/start': 'model-usage',
  'turn/steer': 'model-usage',
  'session/compact': 'model-usage',
  'recap/request': 'model-usage',
  'goal/set': 'model-usage',
  'goal/edit': 'model-usage',
  'goal/resume': 'model-usage',
  'userInput/answer': 'model-usage',
  'userInput/clarify': 'model-usage',
  'subagent/sendMessage': 'model-usage',
  'subagent/followupTask': 'model-usage',
  'subagent/resume': 'model-usage',
  'subagent/reopen': 'model-usage',
  'workflow/resume': 'model-usage',
  // `retry` re-runs a workflow child (model calls); `skip` shares the method,
  // so the whole method takes the stricter class.
  'workflow/childControl': 'model-usage',

  // --- local-exec ---------------------------------------------------------
  'session/userShell': 'local-exec',
};

/**
 * Methods the desktop app never calls even with a user gesture.
 * `session/promptHint` is a display-only model side call; the app has no
 * feature that needs it, so it is blocked outright. (`media/upload` left this
 * list in v0.4: the main process sends it only for a video the user attached.)
 */
export const BLOCKED_METHODS = new Set<string>(['session/promptHint']);

export const CLASS_LABEL: Record<MethodClass, string> = {
  read: 'Chỉ đọc',
  session: 'Ghi session',
  'config-write': 'Ghi cấu hình',
  'model-usage': 'Dùng model',
  'local-exec': 'Chạy lệnh',
};

export function classify(method: string): MethodClass | undefined {
  return METHOD_POLICY[method];
}
