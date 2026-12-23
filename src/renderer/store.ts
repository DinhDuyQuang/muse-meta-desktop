import { useSyncExternalStore } from 'react';
import type {
  AccountState,
  ApprovalDecideResult,
  ApprovalRequestParams,
  ContextUsage,
  CumulativeTokenUsage,
  Goal,
  Item,
  LastTurn,
  ModelListResult,
  PermissionProfileRow,
  ReasoningEffort,
  Session,
  SessionHistory,
  SnapshotState,
  SubscriptionUsage,
  TodoItem,
  UsageRefreshResult,
  TurnError,
  TurnRef,
  UserInputRequestParams,
} from '../shared/msp/msp';
import type {
  AnalysisHistory,
  CliFilesSnapshot,
  CliUpdateCheck,
  CliUpdateResult,
  DbStatus,
  DesktopPrefs,
  HostFlags,
  HostState,
  LibraryAddResult,
  LibraryFilter,
  LibraryItem,
  MediaFile,
  RpcErrorShape,
  RpcOutcome,
  SessionPreview,
  TrashEntry,
} from '../shared/ipc';
import { methodSupport, type CapabilitySnapshot } from '../shared/capabilities';
import type { Risk } from '../shared/audit';
import type { DiffLine } from '../shared/extension-risk';
import { widening } from '../shared/permissions';
import { uuidv7 } from '../shared/uuid';
import { act, muse, read } from './api';
import { baseName, samePath } from './format';
import type { TaskRow } from './tasks';
import type { AutoKind } from '../shared/auto-model';
import { classify as classifyInput, pick as pickAuto } from './auto-model';
import { classifyRefresh, type UsageCheck } from './usage-model';
import { afterRead, pageGap, spliceGap, type GapPage, type ViewEvent } from './view-gap';
import { afterClose, afterOpen, normalize, showHome as homeNav, type ActiveView, type Nav } from './nav';
import { hasOwnPreview, isHiddenRoot, placeOf, previewText, wsKey } from './session-groups';
import { ANALYSIS_PROMPT, withAnalyses } from '../shared/analysis';
import { partFor } from '../shared/attachments';
import { imageEditSupport } from '../shared/image-edit';
import { ragNamespace, type RagMessageInput } from '../shared/rag';
import { SentAttachmentTracker } from '../shared/token-opt';
import { extractMediaPaths } from './media-paths';

export { wsKey };

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface SessionView {
  sessionId: string;
  /** `read`: point-in-time `session/read` (not loaded here). `live`: loaded on this desktop host. */
  mode: 'read' | 'live';
  loading: boolean;
  error?: string;
  order: string[];
  items: Record<string, Item>;
  viewCursor?: string;
  tokenUsage?: CumulativeTokenUsage;
  contextUsage?: ContextUsage | null;
  todo?: TodoItem[] | null;
  goal?: Goal | null;
  activeTurnId: string | null;
  queued: TurnRef[];
  lastTurn?: LastTurn;
  turnError?: TurnError & { turnId: string };
  approvals: Record<string, ApprovalRequestParams>;
  inputs: Record<string, UserInputRequestParams>;
  modelId?: string | null;
  providerId?: string | null;
  effort?: ReasoningEffort | null;
  approvalMode?: string;
  permissionProfileId?: string | null;
  branch?: string | null;
  historyNote?: string;
  /** What "Tự động" mode picked, per turnId sent from this window. */
  autoPicks?: Record<string, AutoTurn>;
}

/** Shown under the user message of a turn sent in "Tự động" mode. */
export interface AutoTurn {
  kind: AutoKind;
  modelId: string | null;
  effort: string;
  /** false: the session kept its model (busy, catalog without the model, or setModel failed). */
  applied: boolean;
}

export interface Toast {
  id: number;
  kind: 'info' | 'error' | 'ok';
  text: string;
}

/** Right Sidebar panels. The allowance lives in the UsageRing popover next to the composer. */
export type Panel = null | 'status' | 'tasks';
/** Workflows, Tác vụ nền and Lịch sử open on top of Home or the chat (they are not screens; Popups.tsx). */
export type Popup = null | 'workflows' | 'tasks' | 'history' | 'trash' | 'library' | 'libraryPick' | 'memory' | 'github' | 'vercel' | 'pipeline';

/** The Library (src/main/library-store.ts) as the Thư viện popup shows it, with the filter in use. */
export interface LibraryState {
  items: LibraryItem[];
  tags: string[];
  filter: LibraryFilter;
  loaded: boolean;
  loading: boolean;
  error?: string;
}

/** Muse Desktop's Trash (src/main/app-trash.ts) as the popup and the sidebar count show it. */
export interface TrashState {
  entries: TrashEntry[];
  loaded: boolean;
  loading: boolean;
  error?: string;
}
export type ModalState =
  | null
  | { kind: 'settings'; tab?: string }
  | { kind: 'profile' }
  | { kind: 'help' }
  | { kind: 'feedback'; classification?: 'bug' | 'badResult' | 'goodResult' | 'other' }
  | { kind: 'recap'; sessionId: string; commandId: string }
  | { kind: 'rename'; sessionId: string; current: string }
  ;

/**
 * One confirmation before a risky action (CORE-03, EXT-04), shown by
 * `confirmAction` above whatever dialog is open (State.confirm), so the
 * dialog underneath keeps its state. The action itself is audited in main
 * when it runs.
 */
export interface ConfirmSpec {
  title: string;
  body: string;
  confirmLabel: string;
  /** How far the action reaches; shown as a labelled badge. */
  risk?: Risk;
  /** The action calls a model (counts against usage). */
  usesModel?: boolean;
  /** Destructive styling for the confirm button. */
  danger?: boolean;
  /** Exact items affected (paths, ids, versions). */
  details?: string[];
  /** What the action is allowed to do once applied. */
  permissions?: string[];
  /** Arbitrary commands, unencrypted connections, inline secrets… */
  warnings?: string[];
  /** Where an extension comes from: label → value. */
  provenance?: Array<[string, string]>;
  /** Config change, secrets masked. */
  diff?: DiffLine[];
  /** A box the user must tick before the confirm button turns on. */
  acknowledge?: string;
  onConfirm: () => void | Promise<void>;
}

export interface RecapResult {
  sessionId: string;
  outcome?: string;
  text?: string;
  title?: string;
  reason?: string;
}

export interface LoginFlow {
  verificationUrl?: string;
  userCode?: string;
  outcome?: string;
  message?: string;
}

export interface Draft {
  modelId?: string;
  effort?: ReasoningEffort;
  profileId?: string;
}

/** A chat belongs to no project (runs in `<data>/general`) or to one pinned project. */
export type TabScope = 'general' | { project: string };

/** One open tab: an existing session, or a draft that becomes one on first send. */
export interface Tab {
  key: string;
  sessionId: string | null;
  /** Working folder of the chat: the project path, or the general folder ('' until known). */
  workspace: string;
  scope: TabScope;
  draft: Draft;
}

export const sameScope = (a: TabScope, b: TabScope): boolean => (a === 'general' || b === 'general' ? a === b : samePath(a.project, b.project));

/** The sidebar's session list for one project workspace (ids into `sessions`). */
export interface WsList {
  ids: string[];
  cursor: string | null;
  loading: boolean;
  loaded: boolean;
  error?: string;
}

/** Key of the "Gần đây" list in `wsLists`: general chats and folders that are not pinned (no "Khác" group). */
export const RECENT_KEY = '__recent__';

/** Stable empty values: a store selector must not return a fresh [] on every call. */
export const NO_TASKS: TaskRow[] = [];
const NO_IDS: string[] = [];

export interface State {
  host: HostState;
  /** What the connected CLI serves (main's capability registry); null while no host is ready. */
  caps: CapabilitySnapshot | null;
  /** Home or the chat of the active tab (nav.ts). The app always opens on Home, with no tab. */
  activeView: ActiveView;
  popup: Popup;
  /** Latest root sessions across every project (Home), ids into `sessions`. */
  recentIds: string[];
  /** Background tasks of every open session (see tasks.ts). */
  taskRows: TaskRow[];
  taskError: string;
  prefs: DesktopPrefs | null;
  cliFiles: CliFilesSnapshot | null;
  /** Workspace of the active tab (kept in sync by activateTab). */
  project: string;
  projectBranch: string | null;
  /** Every session row seen so far, any workspace (lookup cache). */
  sessions: Session[];
  /** Per-project ordered lists, keyed by wsKey(); RECENT_KEY = "Gần đây" (session-groups.ts). */
  wsLists: Record<string, WsList>;
  /** `<data>/general` (path only; main creates the folder on the first general chat). '' until known. */
  generalDir: string;
  /** `<data>/analysis`: hidden analysis sessions (LIB-03) never show in the sidebar, Lịch sử or Home. '' until known. */
  analysisDir: string;
  /** Analysis versions of Library files, by item id (loaded on demand). */
  analyses: Record<string, AnalysisHistory>;
  /** Cached previews of sessions whose list row has no text (src/main/previews.ts). */
  previews: Record<string, SessionPreview>;
  tabs: Tab[];
  activeTab: string | null;
  /** Session of the active tab (kept in sync by activateTab). */
  activeId: string | null;
  /** Sidebar multi-select (for bulk delete); null when not selecting. */
  selection: string[] | null;
  /** Sessions moved to the Trash during this run (hidden until the CLI index catches up; a restore takes them out). */
  deleted: string[];
  trash: TrashState;
  library: LibraryState;
  views: Record<string, SessionView>;
  usage: SubscriptionUsage | null;
  usageFromCache: boolean;
  usageBusy: boolean;
  /** Display name of the subscription tier, from usage/refresh (never print `usage.tier`, the id). */
  usageTierName: string | null;
  /** Outcome of the last allowance check (src/renderer/usage-model.ts). */
  usageCheck: UsageCheck | null;
  /** The UsageRing popover is pinned open (click on the ring or /usage). */
  usagePopover: boolean;
  /** CLI update check / update progress (shared by Settings and the status panel). */
  cliUpdate: { check: CliUpdateCheck | null; busy: 'checking' | 'updating' | null; result: CliUpdateResult | null };
  models: ModelListResult | null;
  profiles: PermissionProfileRow[];
  account: AccountState | null;
  /** Draft settings of the active tab (kept in sync by activateTab). */
  draft: Draft;
  panel: Panel;
  modal: ModalState;
  /** Confirmation on top of `modal` (confirmAction). */
  confirm: ConfirmSpec | null;
  toasts: Toast[];
  recaps: Record<string, RecapResult>;
  login: LoginFlow | null;
  composerSeed: { text: string; nonce: number } | null;
  /** File Explorer "Tag vào chat": paths for the composer of tab `tabKey`. */
  composerMentions: { paths: string[]; nonce: number; tabKey: string } | null;
  /** "Từ Thư viện…": the composer tab the Library picker attaches to. */
  libraryPickFor: string | null;
  /** Library items picked for the composer of tab `tabKey`. */
  composerAttach: { items: AttachmentRef[]; nonce: number; tabKey: string } | null;
  /** The image viewer (CHAT-03): an image of a session's workspace, opened from the chat. */
  lightbox: { sessionId: string; file: MediaFile } | null;
  /** Bumped when an image edit starts or settles (the viewer reloads its version chain). */
  imageEditsRev: number;
  /** The app database (src/main/db.ts); `state: 'error'` shows DbErrorScreen. Null until bootstrap read it. */
  db: DbStatus | null;
}

const initial: State = {
  host: { status: 'idle' },
  caps: null,
  activeView: 'home',
  popup: null,
  recentIds: NO_IDS,
  taskRows: NO_TASKS,
  taskError: '',
  prefs: null,
  cliFiles: null,
  project: '',
  projectBranch: null,
  sessions: [],
  wsLists: {},
  generalDir: '',
  analysisDir: '',
  analyses: {},
  previews: {},
  tabs: [],
  activeTab: null,
  activeId: null,
  selection: null,
  deleted: [],
  trash: { entries: [], loaded: false, loading: false },
  library: { items: [], tags: [], filter: {}, loaded: false, loading: false },
  views: {},
  usage: null,
  usageFromCache: false,
  usageBusy: false,
  usageTierName: null,
  usageCheck: null,
  usagePopover: false,
  cliUpdate: { check: null, busy: null, result: null },
  models: null,
  profiles: [],
  account: null,
  draft: {},
  panel: null,
  modal: null,
  confirm: null,
  toasts: [],
  recaps: {},
  login: null,
  composerSeed: null,
  composerMentions: null,
  libraryPickFor: null,
  composerAttach: null,
  lightbox: null,
  imageEditsRev: 0,
  db: null,
};

let state: State = initial;
const listeners = new Set<() => void>();

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  for (const l of listeners) l();
}

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => selector(state),
  );
}

function patchView(id: string, fn: (v: SessionView) => Partial<SessionView>): void {
  setState((s) => {
    const v = s.views[id];
    if (!v) return {};
    return { views: { ...s.views, [id]: { ...v, ...fn(v) } } };
  });
}

/**
 * Approvals / user-input prompts that already reached a terminal state, keyed
 * `sessionId|id`. The host can deliver a late `approval/updated` (e.g. the
 * auto-review verdict lands after the user decided) or a re-issued
 * `*\/request` after the matching `*\/resolved`/`settled`; folding those would
 * resurrect a card whose every click then fails with "already resolved".
 */
const settledPrompts = new Set<string>();
const promptKey = (sessionId: string, id: string) => `${sessionId}|${id}`;
const isSettled = (sessionId: string, id: string) => settledPrompts.has(promptKey(sessionId, id));

function markApprovalSettled(sessionId: string, approvalId: string): void {
  settledPrompts.add(promptKey(sessionId, approvalId));
  patchView(sessionId, (v) => {
    if (!v.approvals[approvalId]) return {};
    const { [approvalId]: _gone, ...rest } = v.approvals;
    return { approvals: rest };
  });
}

function markInputSettled(sessionId: string, userInputId: string): void {
  settledPrompts.add(promptKey(sessionId, userInputId));
  patchView(sessionId, (v) => {
    if (!v.inputs[userInputId]) return {};
    const { [userInputId]: _gone, ...rest } = v.inputs;
    return { inputs: rest };
  });
}

function emptyView(sessionId: string, mode: SessionView['mode']): SessionView {
  return { sessionId, mode, loading: true, order: [], items: {}, activeTurnId: null, queued: [], approvals: {}, inputs: {} };
}

// ---------------------------------------------------------------------------
// Toasts and errors
// ---------------------------------------------------------------------------

let toastId = 1;
export function toast(text: string, kind: Toast['kind'] = 'info'): void {
  const id = toastId++;
  setState((s) => ({ toasts: [...s.toasts, { id, kind, text }].slice(-5) }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 9000 : 4500);
}

const KIND_TEXT: Record<string, string> = {
  sessionInUse: 'Session đang được mở bởi một tiến trình Muse khác (ví dụ một terminal đang chạy muse). Hãy đóng nó ở đó trước, hoặc xem ở chế độ chỉ đọc.',
  sessionNotFound: 'Không tìm thấy session.',
  sessionNotLoaded: 'Session chưa được nạp trên host của Desktop.',
  capabilityRequired: 'Muse CLI không cấp quyền cho thao tác này trên kết nối hiện tại.',
  methodNotFound: 'Phiên bản Muse CLI hiện tại không hỗ trợ thao tác này (hoặc không cấp cho kết nối này).',
  experimentalRequired: 'Thao tác này thuộc nhóm thử nghiệm của Muse CLI.',
  hostNotReady: 'Muse CLI chưa sẵn sàng.',
  hostReconnecting: 'Muse CLI đang kết nối lại, thử lại sau giây lát.',
  backpressured: 'Muse CLI đang bận, thử lại sau giây lát.',
  overloaded: 'Muse CLI đang quá tải, thử lại sau.',
};

export function errorText(e: RpcErrorShape): string {
  const kind = e.data?.kind;
  // Refused by the capability registry in main: the message already is the reason.
  if (kind === 'methodUnavailable') return e.message;
  const base = (kind && KIND_TEXT[kind]) || e.message;
  const reason = typeof e.data?.reason === 'string' ? ` (${e.data.reason})` : '';
  const gate = typeof e.data?.gate === 'string' && e.data.gate ? ` (tính năng "${e.data.gate}" đang tắt)` : '';
  return base + reason + gate;
}

function fail(o: RpcOutcome, prefix?: string): void {
  if (!o.ok) toast((prefix ? prefix + ': ' : '') + errorText(o.error), 'error');
}

// ---------------------------------------------------------------------------
// View folding (MSP view events -> transcript state)
// ---------------------------------------------------------------------------

function upsertItem(v: SessionView, item: Item, force = false): Partial<SessionView> {
  const prev = v.items[item.itemId];
  if (prev && !force && prev.revision > item.revision) return {};
  const items = { ...v.items, [item.itemId]: prev && prev.revision === item.revision && !force ? { ...prev, ...item } : item };
  const order = prev ? v.order : [...v.order, item.itemId];
  return { items, order };
}

function appendDelta(item: Item, field: string | undefined, delta: string): Item {
  const f = field || 'text';
  const next: any = { ...item };
  if (f === 'text') next.text = (item.text || '') + delta;
  else if (f === 'output') next.visibleOutput = (item.visibleOutput || '') + delta;
  else if (f.startsWith('summary.')) {
    const i = Number(f.slice(8));
    const arr = [...(item.summary || [])];
    while (arr.length <= i) arr.push('');
    arr[i] = (arr[i] || '') + delta;
    next.summary = arr;
  } else {
    // Generic dotted path append (forward compatible).
    const parts = f.split('.');
    let o = next;
    for (let k = 0; k < parts.length - 1; k++) {
      o[parts[k]] = Array.isArray(o[parts[k]]) ? [...o[parts[k]]] : { ...(o[parts[k]] || {}) };
      o = o[parts[k]];
    }
    const last = parts[parts.length - 1];
    o[last] = (typeof o[last] === 'string' ? o[last] : '') + delta;
  }
  return next as Item;
}

/**
 * Apply one view/command-plane event to a session view. Returns the patch.
 * Forward compatible: unknown methods and fields are ignored, a missing or
 * malformed payload changes nothing. Exported for the unit tests.
 */
export function foldEvent(v: SessionView, method: string, p: any): Partial<SessionView> {
  if (!p || typeof p !== 'object') return {};
  if ((method === 'item/started' || method === 'item/updated' || method === 'item/completed') && (!p.item || typeof p.item.itemId !== 'string')) return {};
  if (p.viewCursor && typeof p.viewCursor === 'string') v = { ...v, viewCursor: p.viewCursor };
  const cur = p.viewCursor ? { viewCursor: p.viewCursor as string } : {};
  switch (method) {
    case 'item/started':
    case 'item/updated':
      return { ...cur, ...upsertItem(v, p.item) };
    case 'item/completed':
      return { ...cur, ...upsertItem(v, p.item, (v.items[p.item.itemId]?.revision ?? 0) <= p.item.revision) };
    case 'item/delta': {
      const it = v.items[p.itemId];
      if (!it) return cur;
      return { ...cur, items: { ...v.items, [p.itemId]: appendDelta(it, p.field, p.delta || '') } };
    }
    case 'turn/started':
      // Replayed after its own `turn/completed` (a gap fill or a re-read racing live events): the turn is over.
      if (v.lastTurn?.turnId === p.turnId) return cur;
      return { ...cur, activeTurnId: p.turnId, turnError: undefined, queued: v.queued.filter((q) => q.turnId !== p.turnId) };
    case 'turn/completed': {
      const lastTurn: LastTurn = { turnId: p.turnId, terminal: p.terminal, error: p.error, reason: p.reason };
      return {
        ...cur,
        activeTurnId: v.activeTurnId === p.turnId ? null : v.activeTurnId,
        lastTurn,
        turnError: p.terminal === 'failed' && p.error ? { ...p.error, turnId: p.turnId } : undefined,
      };
    }
    case 'turn/unqueued':
    case 'turn/retracted':
      return { ...cur, queued: v.queued.filter((q) => q.turnId !== p.turnId) };
    case 'session/tokenUsage':
      return { ...cur, tokenUsage: p.cumulative };
    case 'session/contextUsage':
      return { ...cur, contextUsage: { pressure: p.pressure, usedTokens: p.usedTokens, windowTokens: p.windowTokens } };
    case 'session/todoListChanged':
      return { ...cur, todo: p.items };
    case 'session/goalChanged':
      return { ...cur, goal: p.goal };
    case 'session/modelChanged':
      return { ...cur, modelId: p.modelId, providerId: p.providerId };
    case 'session/reasoningEffortChanged':
      // CLI 1.5.x sends `null` when the effort was cleared: back to the default.
      return { ...cur, effort: p.reasoningEffort ?? null };
    case 'session/approvalModeChanged':
      return { ...cur, approvalMode: p.mode };
    case 'session/permissionProfileChanged':
      return { ...cur, permissionProfileId: p.profileId };
    case 'session/branchChanged':
      return { ...cur, branch: p.branch };
    case 'approval/requested':
    case 'approval/updated': {
      if (isSettled(v.sessionId, p.approvalId)) return cur;
      const prev = v.approvals[p.approvalId];
      // An update for an approval we never saw requested carries no full subject; don't invent a card from it.
      if (!prev && method === 'approval/updated' && !p.subject) return cur;
      const merged = { ...(prev || {}), ...p } as ApprovalRequestParams;
      return { ...cur, approvals: { ...v.approvals, [p.approvalId]: merged } };
    }
    case 'approval/resolved': {
      settledPrompts.add(promptKey(v.sessionId, p.approvalId));
      const { [p.approvalId]: _gone, ...rest } = v.approvals;
      return { ...cur, approvals: rest };
    }
    case 'userInput/requested':
      if (isSettled(v.sessionId, p.userInputId)) return cur;
      return { ...cur, inputs: { ...v.inputs, [p.userInputId]: p } };
    case 'userInput/settled': {
      settledPrompts.add(promptKey(v.sessionId, p.userInputId));
      const { [p.userInputId]: _gone, ...rest } = v.inputs;
      return { ...cur, inputs: rest };
    }
    default:
      return cur;
  }
}

function applySnapshotState(st: SnapshotState): Partial<SessionView> {
  const items: Record<string, Item> = {};
  const order: string[] = [];
  for (const it of st.items || []) {
    items[it.itemId] = it;
    order.push(it.itemId);
  }
  const approvals: Record<string, ApprovalRequestParams> = {};
  return {
    items,
    order,
    tokenUsage: st.tokenUsage,
    contextUsage: st.contextUsage ?? null,
    todo: st.todoList?.items ?? null,
    goal: st.goal,
    activeTurnId: st.activeTurn?.turnId ?? null,
    queued: st.queuedTurns || [],
    modelId: st.effectiveModel?.modelId,
    providerId: st.effectiveModel?.providerId,
    effort: st.reasoningEffort?.reasoningEffort ?? null,
    approvalMode: st.approvalMode?.mode,
    branch: st.branch?.branch ?? null,
    approvals,
  };
}

async function foldHistory(sessionId: string, history: SessionHistory, viewCursor: string): Promise<Partial<SessionView>> {
  if (history.mode === 'inline' && history.items) {
    const items: Record<string, Item> = {};
    const order: string[] = [];
    for (const it of history.items) {
      items[it.itemId] = it;
      order.push(it.itemId);
    }
    return { items, order, viewCursor };
  }
  if ((history.mode === 'snapshot' || history.mode === 'anchoredSnapshot') && history.snapshot) {
    return { ...applySnapshotState(history.snapshot.state), viewCursor: history.snapshot.viewCursor || viewCursor };
  }
  // mode "none" (budget/unavailable): page the view from the start, bounded.
  let v = emptyView(sessionId, 'read');
  let cursor: string | undefined;
  for (let page = 0; page < 30; page++) {
    const r = await read<{ events: Array<{ method: string; params: any }>; nextCursor: string | null }>('view/page', {
      sessionId,
      limit: 1000,
      direction: 'forward',
      ...(cursor ? { cursor } : {}),
    });
    if (!r.ok) {
      return { ...pick(v), historyNote: `Không tải được lịch sử: ${errorText(r.error)}` };
    }
    for (const ev of r.result.events) v = { ...v, ...foldEvent(v, ev.method, ev.params) };
    if (!r.result.nextCursor) return { ...pick(v), viewCursor };
    cursor = r.result.nextCursor;
  }
  return { ...pick(v), viewCursor, historyNote: 'Lịch sử dài: chỉ hiển thị phần đầu. Mở trong terminal để xem đầy đủ.' };
}

function pick(v: SessionView): Partial<SessionView> {
  const { sessionId: _a, mode: _b, loading: _c, ...rest } = v;
  return rest;
}

function sessionFacts(s: Session): Partial<SessionView> {
  const anyS = s as any;
  return {
    modelId: s.modelId,
    providerId: s.providerId,
    approvalMode: s.approvalMode?.mode,
    permissionProfileId: anyS.permissionState?.profileId ?? undefined,
    branch: s.branch ?? undefined,
    activeTurnId: s.activeTurnId,
  };
}

// ---------------------------------------------------------------------------
// Notification routing
// ---------------------------------------------------------------------------

/** Which sidebar list a session belongs to (session-groups.ts): a pinned project key, RECENT_KEY, or none. */
function groupOf(s: State, row: Session): string | null {
  const place = placeOf(row, { pinned: s.prefs?.workspaces || [], generalDir: s.generalDir, hiddenRoots: hiddenRoots(s), deleted: s.deleted });
  return !place ? null : 'project' in place ? place.project : RECENT_KEY;
}

function upsertSessionRow(row: Session): void {
  setState((s) => {
    if (s.deleted.includes(row.sessionId)) return {};
    const i = s.sessions.findIndex((x) => x.sessionId === row.sessionId);
    const sessions = [...s.sessions];
    if (i >= 0) sessions[i] = { ...sessions[i], ...row };
    else sessions.unshift(row);
    if (i >= 0 || (row.kind && row.kind !== 'root')) return { sessions };
    // New root session: put it on top of its group (if that group is loaded).
    const g = groupOf(s, row);
    if (!g) return { sessions };
    const list = s.wsLists[g];
    if (!list || !list.loaded || list.ids.includes(row.sessionId)) return { sessions };
    return { sessions, wsLists: { ...s.wsLists, [g]: { ...list, ids: [row.sessionId, ...list.ids] } } };
  });
}

function patchSessionRow(id: string, patch: Partial<Session>): void {
  setState((s) => {
    const i = s.sessions.findIndex((x) => x.sessionId === id);
    if (i < 0) return {};
    const next = [...s.sessions];
    next[i] = { ...next[i], ...patch };
    return { sessions: next };
  });
}

export function handleNotification(method: string, p: any): void {
  // Hidden analysis sessions (LIB-03) have no view: their events end here.
  const run = typeof p?.sessionId === 'string' ? analysisRuns.get(p.sessionId) : undefined;
  if (run) {
    onAnalysisEvent(p.sessionId, run, method, p);
    return;
  }
  if (method === 'turn/completed') {
    onImageEditTurn(p);
    if (typeof p?.sessionId === 'string') queueMicrotask(() => indexSessionForRag(p.sessionId));
  }
  switch (method) {
    case 'usage/changed':
      // A fresh observation from the host: the figures are current again.
      setState({ usage: p as SubscriptionUsage, usageFromCache: false, usageCheck: { atMs: Date.now(), outcome: 'data' } });
      return;
    case 'session/started':
      upsertSessionRow(p.session);
      return;
    case 'session/listChanged':
      upsertSessionRow(p.session);
      return;
    case 'session/statusChanged':
      patchSessionRow(p.sessionId, { status: p.status, attention: p.attention });
      if (p.status === 'idle') patchView(p.sessionId, (v) => ({ activeTurnId: null, queued: v.queued }));
      return;
    case 'session/closed':
      patchSessionRow(p.sessionId, { status: 'notLoaded', activeTurnId: null });
      patchView(p.sessionId, () => ({ mode: 'read', activeTurnId: null, approvals: {}, inputs: {} }));
      return;
    case 'session/nameChanged':
      patchSessionRow(p.sessionId, { name: p.name, generatedName: p.generatedName });
      break;
    case 'account/changed':
      setState({ account: p });
      return;
    case 'account/loginCompleted':
      setState((s) => ({ login: { ...(s.login || {}), outcome: p.outcome, message: p.message } }));
      void refreshAccount();
      toast(p.outcome === 'granted' ? 'Đăng nhập thành công.' : `Đăng nhập: ${p.outcome}${p.message ? ' — ' + p.message : ''}`, p.outcome === 'granted' ? 'ok' : 'error');
      return;
    case 'recap/completed':
      setState((s) => ({ recaps: { ...s.recaps, [p.commandId]: { sessionId: p.sessionId, outcome: p.outcome, text: p.text, title: p.title, reason: p.reason } } }));
      return;
    case 'view/gap':
      void fillGap(p.sessionId, p.after, p.next);
      return;
  }
  const sid = p?.sessionId;
  if (typeof sid === 'string' && state.views[sid]) {
    // A `view/gap` fill is in flight for this session: fold after the missing range (view-gap.ts).
    const fill = gapFills.get(sid);
    if (fill) fill.buffered.push({ method, params: p });
    else patchView(sid, (v) => foldEvent(v, method, p));
  }
}

export function handleServerRequest(method: string, p: any): void {
  // Same payload as the paired *requested notification; dedupe by id.
  if (method === 'approval/request') handleNotification('approval/requested', p);
  else if (method === 'userInput/request') handleNotification('userInput/requested', p);
}

/** Sessions with a `view/gap` fill in flight; their live view events wait in `buffered`. */
const gapFills = new Map<string, { buffered: ViewEvent[]; again: boolean }>();

/**
 * Splice-fill of a `view/gap` (view-gap.ts). Before 0.5 the missing events
 * were folded after newer live ones (a stale `turn/started` could mark a
 * finished turn as running), the view cursor went backwards, and a failed
 * page left the hole unnoticed (a workflow card could stay "running"). Now:
 * buffer live events, fold `(after, next)`, then the buffer. When the hole
 * cannot be proven closed (page error, `next` never seen, another gap
 * meanwhile), the session is re-read instead (`session/read`, mode kept).
 */
async function fillGap(sessionId: string, after: string, next: string): Promise<void> {
  const running = gapFills.get(sessionId);
  if (running) {
    running.again = true;
    return;
  }
  const fill = { buffered: [] as ViewEvent[], again: false };
  gapFills.set(sessionId, fill);
  try {
    const r = await pageGap(
      async (cursor) => {
        const o = await read<GapPage>('view/page', { sessionId, cursor, limit: 1000, direction: 'forward' });
        return o.ok ? { ok: true as const, result: o.result } : { ok: false as const, error: errorText(o.error) };
      },
      after,
      next,
    );
    if (r.ok && r.reached && !fill.again) {
      patchView(sessionId, (v) => spliceGap(v, after, r.missing, fill.buffered, foldEvent));
      return;
    }
    // Buffered events already in the re-read are dropped (an `item/delta` folded twice duplicates text).
    let head: string | undefined;
    let received = 0;
    await loadView(sessionId, true, true, (cursor) => {
      head = cursor;
      received = fill.buffered.length;
    });
    patchView(sessionId, (v) => spliceGap(v, '', [], afterRead(fill.buffered, head, received), foldEvent));
  } finally {
    gapFills.delete(sessionId);
  }
}

// ---------------------------------------------------------------------------
// Host / bootstrap
// ---------------------------------------------------------------------------

export async function bootstrap(): Promise<void> {
  const [prefs, cliFiles, host, db, paths] = await Promise.all([muse.prefs.get(), muse.cli.files(), muse.host.state(), muse.db.status(), muse.paths.get()]);
  // The general chat folder's path, for grouping; the folder itself is created on the first general chat.
  const sep = paths.dataRoot.includes('\\') ? '\\' : '/';
  const generalDir = paths.dataRoot.replace(/[\\/]+$/, '') + sep + 'general';
  const analysisDir = paths.dataRoot.replace(/[\\/]+$/, '') + sep + 'analysis';
  // NAV-01: always Home with no tab. The `openTabs`/`activeTabIndex` values a
  // previous version saved are neither read nor written (they stay in state.json).
  setState({ prefs, cliFiles, host, db, generalDir, analysisDir, tabs: [], activeTab: null, activeView: 'home' });
  const onHost = (h: HostState) => {
    const wasReady = state.host.status === 'ready';
    const wasReconnecting = state.host.status === 'reconnecting';
    setState({ host: h });
    // Main switched to the Docker runtime by itself (no local CLI, Muse container found): pick up the new prefs.
    if ('cli' in h && h.cli?.source === 'docker' && state.prefs?.runtime !== 'docker') void muse.prefs.get().then((p) => setState({ prefs: p }));
    if (h.status === 'ready' && !wasReady) {
      if (wasReconnecting) toast('Đã kết nối lại Muse CLI. Các session đang mở được tải lại ở chế độ chỉ đọc.', 'ok');
      void onHostReady();
    }
    if (h.status !== 'ready' && wasReady) {
      // A running analysis cannot finish on a host that is gone.
      abortAnalyses('Mất kết nối Muse CLI trong lúc phân tích.');
      abortImageEdits('Mất kết nối Muse CLI trong lúc sửa ảnh.');
      // Host gone: every live view falls back to read mode.
      setState((s) => {
        const views: Record<string, SessionView> = {};
        for (const [k, v] of Object.entries(s.views)) views[k] = { ...v, mode: 'read', activeTurnId: null, approvals: {}, inputs: {} };
        return { views };
      });
    }
  };
  muse.host.onState(onHost);
  muse.host.onCapabilities((caps) => setState({ caps }));
  // A change between the first read and the subscription would be lost
  // (the Docker runtime's precheck can fail within milliseconds): read once more.
  const now = await muse.host.state();
  if (now.status !== state.host.status) onHost(now);
  muse.msp.onNotification(handleNotification);
  muse.msp.onServerRequest(handleServerRequest);
  // userSettings.json edited by hand: take the new values as they are.
  muse.prefs.onChanged((p) => {
    setState({ prefs: p });
    toast('Đã nạp lại userSettings.json.', 'info');
  });
  muse.app.onNotice((text) => toast(text, 'ok'));
  // The sidebar shows how many chats are in the Trash (main purged expired ones at startup,
  // and tells when the 6-hour purge removes more).
  muse.trash.onChanged(() => void loadTrash());
  void loadTrash();
  if (host.status === 'ready') void onHostReady();
  // The account allowance changes as any client uses it; keep it current.
  setInterval(() => {
    if (state.host.status === 'ready' && document.visibilityState === 'visible') void refreshUsage(true);
  }, 5 * 60_000);
}

/** A host was ready before in this run: the next `ready` follows a reconnect or a restart. */
let hadHost = false;

/** Everything here is read-only and local to the CLI host (no model call). */
async function onHostReady(): Promise<void> {
  const prefs = state.prefs;
  const again = hadHost;
  hadHost = true;
  // Main builds the registry before reporting `ready`; its event may have gone out before we subscribed.
  void muse.host.capabilities().then((caps) => setState({ caps }));
  const [usage, models, profiles] = await Promise.all([
    read<{ usage?: SubscriptionUsage }>('usage/read'),
    read<ModelListResult>('model/list', {}),
    read<{ profiles: PermissionProfileRow[] }>('permissionProfile/list', {}),
  ]);
  if (usage.ok && usage.result.usage) setState({ usage: usage.result.usage, usageFromCache: false });
  else if (prefs?.lastUsage) setState({ usage: prefs.lastUsage as SubscriptionUsage, usageFromCache: true });
  // Account-wide allowance straight from the provider (no session, no model turn).
  void refreshUsage(true);
  if (models.ok) setState({ models: models.result });
  if (profiles.ok) setState({ profiles: profiles.result.profiles });
  void refreshAccount();
  // `deleted` is kept for the whole run: a host started before the deletion
  // still lists the session until the next host start rebuilds its index.
  await refreshSessions();
  void loadRecentSessions();
  // After a reconnect/restart, views already shown are re-read from the new host (still read-only):
  // they show what the CLI actually recorded, e.g. whether a prompt sent while the host went down landed.
  if (again) for (const id of Object.keys(state.views)) void loadView(id, true);
}

export async function refreshAccount(): Promise<void> {
  const a = await read<AccountState>('account/read');
  if (a.ok) setState({ account: a.result });
}

/**
 * Asks the provider for the account's current allowance (`usage/refresh`):
 * one figure for the whole account, across every session and client, with
 * no session needed and no model turn. Falls back to the host's last
 * observation (`usage/read`) when the refresh is refused or rate limited.
 * The outcome lands in `usageCheck` (no data, no subscription, error), so
 * the ring and popover can say why figures are missing or old.
 */
export async function refreshUsage(quiet = false): Promise<void> {
  if (state.usageBusy) return;
  setState({ usageBusy: true });
  try {
    const r = await read<UsageRefreshResult>('usage/refresh', {});
    const c = classifyRefresh(r, Date.now(), errorText);
    if (c.tierName) setState({ usageTierName: c.tierName });
    if (c.usage) {
      setState({ usage: c.usage, usageFromCache: false, usageCheck: c.check });
      void muse.prefs.set({ lastUsage: c.usage });
      return;
    }
    if (c.check.outcome === 'error' || c.check.outcome === 'rateLimited') {
      const fb = await read<{ usage?: SubscriptionUsage }>('usage/read');
      if (fb.ok && fb.result.usage) {
        setState({ usage: fb.result.usage, usageFromCache: false, usageCheck: { atMs: c.check.atMs, outcome: 'data' } });
        return;
      }
      if (!quiet) {
        if (c.check.outcome === 'rateLimited') toast(`Vừa làm mới hạn mức, thử lại sau ${Math.max(1, Math.ceil((c.check.retryAfterMs ?? 30_000) / 1000))} giây.`);
        else toast(`Không đọc được hạn mức: ${c.check.error}`, 'error');
      }
      // Rate limited: the last figures stay as they were (not an error).
      if (c.check.outcome === 'rateLimited' && state.usageCheck) return;
    }
    setState({ usageCheck: c.check });
  } finally {
    setState({ usageBusy: false });
  }
}

/** Opens (or closes) the UsageRing popover next to the composer; `/usage` opens it. */
export function setUsagePopover(open: boolean): void {
  setState({ usagePopover: open });
}

// ---------------------------------------------------------------------------
// Muse Code CLI update
// ---------------------------------------------------------------------------

function patchCliUpdate(p: Partial<State['cliUpdate']>): void {
  setState((s) => ({ cliUpdate: { ...s.cliUpdate, ...p } }));
}

/** Compares the installed CLI with its release channel. Read-only. */
export async function checkCliUpdate(): Promise<void> {
  if (state.cliUpdate.busy) return;
  patchCliUpdate({ busy: 'checking', result: null });
  try {
    const check = await muse.cli.checkUpdate();
    patchCliUpdate({ check });
    if (!check.ok) toast(`Không kiểm tra được bản cập nhật: ${check.error}`, 'error');
  } finally {
    patchCliUpdate({ busy: null });
  }
}

/** Asks for confirmation, runs the official launcher update, then reconnects. */
export function confirmCliUpdate(): void {
  const c = state.cliUpdate.check;
  if (!c?.ok || !c.updateAvailable || !c.canUpdate || state.cliUpdate.busy) return;
  const anyRunning = Object.values(state.views).some((v) => v.mode === 'live' && v.activeTurnId);
  confirmAction({
    title: 'Cập nhật Muse Code CLI',
    risk: 'execute',
    body: `Launcher chính thức của Muse CLI sẽ tải và kiểm tra (sha256) phiên bản ${c.latest}, rồi chuyển sang dùng phiên bản này. Terminal và Desktop dùng chung bản cài nên cả hai đều được cập nhật.`,
    provenance: [
      ['Nguồn', `Kênh phát hành ${c.channel} của Muse CLI`],
      ['Phiên bản', `${c.current || 'không rõ'} → ${c.latest}`],
      ['Kiểm tra', 'sha256 do launcher chính thức thực hiện'],
    ],
    details: [
      anyRunning
        ? 'Có lượt chat đang chạy: Desktop sẽ không tự khởi động lại kết nối. Hãy khởi động lại sau khi lượt chat xong.'
        : 'Sau khi cập nhật, Desktop khởi động lại kết nối tới CLI. Session đang mở được đóng có trật tự, dữ liệu không mất.',
    ],
    confirmLabel: 'Cập nhật',
    onConfirm: () => void runCliUpdate(),
  });
}

async function runCliUpdate(): Promise<void> {
  patchCliUpdate({ busy: 'updating', result: null });
  let result: CliUpdateResult;
  try {
    result = await muse.cli.update();
  } finally {
    patchCliUpdate({ busy: null });
  }
  patchCliUpdate({ result });
  if (!result.ok) {
    toast(`Cập nhật thất bại: ${result.error}`, 'error');
    return;
  }
  if (!result.changed) {
    toast(`Muse CLI vẫn ở phiên bản ${result.to || result.from || '—'}.`, 'info');
    void checkCliUpdate();
    return;
  }
  toast(`Đã cập nhật Muse CLI ${result.from || '?'} → ${result.to}.`, 'ok');
  const anyRunning = Object.values(state.views).some((v) => v.mode === 'live' && v.activeTurnId);
  if (!anyRunning) await muse.host.restart();
  else toast('Khởi động lại kết nối CLI (Cài đặt ▸ Chẩn đoán) sau khi lượt chat xong để dùng phiên bản mới.', 'info');
  void checkCliUpdate();
}

export async function refreshCliFiles(): Promise<void> {
  setState({ cliFiles: await muse.cli.files() });
}

// ---------------------------------------------------------------------------
// Sessions list
// ---------------------------------------------------------------------------

function mergeRows(rows: Session[]): void {
  setState((s) => {
    const sessions = [...s.sessions];
    for (const row of rows) {
      const i = sessions.findIndex((x) => x.sessionId === row.sessionId);
      if (i >= 0) sessions[i] = { ...sessions[i], ...row };
      else sessions.push(row);
    }
    return { sessions };
  });
}

function patchList(key: string, patch: Partial<WsList>): void {
  const empty: WsList = { ids: [], cursor: null, loading: false, loaded: false };
  setState((s) => ({ wsLists: { ...s.wsLists, [key]: { ...(s.wsLists[key] ?? empty), ...patch } } }));
}

const PAGE = 40;

/**
 * Loads one sidebar list with `session/list` (read-only, no lease).
 * A pinned project uses the server-side `workspaceRoot` filter; "Gần đây"
 * (RECENT_KEY) pages the unfiltered list (100 rows, at most 5 pages) and keeps
 * the rows groupSessions puts in `recent`: general chats and folders that are
 * not pinned.
 */
export async function loadWorkspace(ws: string, more = false): Promise<void> {
  if (state.host.status !== 'ready') return;
  const recent = ws === RECENT_KEY;
  const key = recent ? RECENT_KEY : wsKey(ws);
  const cur = state.wsLists[key];
  if (cur?.loading) return;
  patchList(key, { loading: true, error: undefined });
  const base: Record<string, unknown> = { limit: recent ? 100 : PAGE };
  if (!recent) base.workspaceRoot = ws;

  let cursor = more ? cur?.cursor ?? null : null;
  const found: Session[] = [];
  // "Gần đây": keep paging until there is something to show (bounded).
  for (let page = 0; page < (recent ? 5 : 1); page++) {
    const r = await read<{ sessions: Session[]; nextCursor: string | null }>('session/list', { ...base, ...(cursor ? { cursor } : {}) });
    if (!r.ok) {
      patchList(key, { loading: false, error: errorText(r.error) });
      return;
    }
    let rows = r.result.sessions.filter((x) => (!x.kind || x.kind === 'root') && !state.deleted.includes(x.sessionId));
    if (recent) rows = rows.filter((x) => groupOf(state, x) === RECENT_KEY);
    found.push(...rows);
    cursor = r.result.nextCursor;
    if (!cursor || found.length >= PAGE) break;
  }
  mergeRows(found);
  const ids = found.map((x) => x.sessionId);
  setState((s) => {
    const prev = s.wsLists[key];
    const merged = more && prev ? [...prev.ids, ...ids.filter((i) => !prev.ids.includes(i))] : ids;
    return { wsLists: { ...s.wsLists, [key]: { ids: merged, cursor, loading: false, loaded: true } } };
  });
  void fillPreviews(found);
}

/** Rows read outside the sidebar lists (Lịch sử popup): known to openSession, previews filled like the sidebar. */
export function rememberSessions(rows: Session[]): void {
  mergeRows(rows);
  void fillPreviews(rows);
}

/** Reloads every pinned project list and "Gần đây". */
export async function refreshSessions(): Promise<void> {
  const prefs = state.prefs;
  if (!prefs || state.host.status !== 'ready') return;
  await Promise.all([...prefs.workspaces.map((w) => loadWorkspace(w)), loadWorkspace(RECENT_KEY)]);
}

export async function toggleWorkspace(ws: string): Promise<void> {
  const prefs = state.prefs;
  if (!prefs) return;
  const key = wsKey(ws);
  const open = prefs.expandedProjects.some((p) => wsKey(p) === key);
  const expandedProjects = open ? prefs.expandedProjects.filter((p) => wsKey(p) !== key) : [...prefs.expandedProjects, ws];
  await updatePrefs({ expandedProjects });
  if (!open && !state.wsLists[key]?.loaded) await loadWorkspace(ws);
}

/** Pins a project folder in the sidebar (desktop prefs only) and expands it. */
export async function addWorkspace(dir: string, openDraft = true): Promise<void> {
  const prefs = state.prefs;
  if (!prefs) return;
  const exists = prefs.workspaces.some((w) => samePath(w, dir));
  const workspaces = exists ? prefs.workspaces : [...prefs.workspaces, dir];
  const expandedProjects = prefs.expandedProjects.some((p) => samePath(p, dir)) ? prefs.expandedProjects : [...prefs.expandedProjects, dir];
  const recentProjects = [dir, ...prefs.recentProjects.filter((p) => !samePath(p, dir))].slice(0, 12);
  await updatePrefs({ workspaces, expandedProjects, recentProjects, lastProject: dir });
  // Rows of this folder were listed under "Gần đây" until now.
  if (!exists && state.wsLists[RECENT_KEY]?.loaded) void loadWorkspace(RECENT_KEY);
  await loadWorkspace(dir);
  if (openDraft) newDraft({ project: dir });
}

/** Folder picker → pinned project. Returns the folder (null when cancelled). */
export async function pickProject(openDraft = true): Promise<string | null> {
  const dir = await muse.dialog.pickFolder();
  if (dir) await addWorkspace(dir, openDraft);
  return dir;
}

/** Unpins a project from the sidebar. Its sessions stay on disk (and show under "Gần đây"). */
export async function removeWorkspace(dir: string): Promise<void> {
  const prefs = state.prefs;
  if (!prefs) return;
  await updatePrefs({
    workspaces: prefs.workspaces.filter((w) => !samePath(w, dir)),
    expandedProjects: prefs.expandedProjects.filter((w) => !samePath(w, dir)),
  });
  setState((s) => {
    const { [wsKey(dir)]: _gone, ...rest } = s.wsLists;
    return { wsLists: rest };
  });
  void loadWorkspace(RECENT_KEY);
}

// ---------------------------------------------------------------------------
// Previews (src/main/previews.ts, docs/cli-compat.md §1)
// ---------------------------------------------------------------------------

/** Sessions whose preview was looked up in this run (cache, then at most one `session/read`). */
const previewAsked = new Set<string>();
const previewQueue: string[] = [];
let previewsInFlight = 0;
const PREVIEW_READS = 4;

/**
 * Rows of `session/list` without name/title/first prompt: take the cached
 * preview, else read the session once (`session/read` with `excludeItems`,
 * read-only, at most 4 in flight) and cache what it says.
 */
async function fillPreviews(rows: Session[]): Promise<void> {
  const missing = rows.filter((r) => !hasOwnPreview(r) && !previewAsked.has(r.sessionId)).map((r) => r.sessionId);
  if (!missing.length) return;
  for (const id of missing) previewAsked.add(id);
  const cached: Record<string, SessionPreview> = {};
  for (let i = 0; i < missing.length; i += 200) Object.assign(cached, await muse.previews.get(missing.slice(i, i + 200)));
  if (Object.keys(cached).length) setState((s) => ({ previews: { ...s.previews, ...cached } }));
  previewQueue.push(...missing.filter((id) => !cached[id]));
  pumpPreviews();
}

function pumpPreviews(): void {
  while (previewsInFlight < PREVIEW_READS && previewQueue.length) {
    const id = previewQueue.shift()!;
    previewsInFlight++;
    void readPreview(id).finally(() => {
      previewsInFlight--;
      pumpPreviews();
    });
  }
}

async function readPreview(id: string): Promise<void> {
  if (state.host.status !== 'ready') return;
  const r = await read<{ session: Session }>('session/read', { sessionId: id, excludeItems: true });
  if (!r.ok) return;
  const s = r.result.session;
  const p: SessionPreview = { title: s.name || s.generatedName || s.title || null, firstPrompt: s.firstUserPrompt || null };
  if (!p.title && !p.firstPrompt) return;
  setState((st) => ({ previews: { ...st.previews, [id]: p } }));
  await muse.previews.put(id, p);
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

let tabSeq = 1;
const newKey = () => `t${Date.now().toString(36)}${tabSeq++}`;

/** Mirrors the facts of tab `key` into activeId/project/draft without changing the view. */
function selectTab(key: string | null): void {
  const tab = key ? state.tabs.find((t) => t.key === key) : undefined;
  const project = tab?.workspace || '';
  const changedWs = project !== state.project;
  setState({ activeTab: tab?.key ?? null, activeId: tab?.sessionId ?? null, project, draft: tab?.draft ?? {}, ...(changedWs ? { projectBranch: null } : {}) });
  if (changedWs && project) void muse.fs.gitBranch(project).then((b) => state.project === project && setState({ projectBranch: b }));
}

const navOf = (s: State): Nav => ({ activeView: s.activeView, activeTab: s.activeTab });

/** Applies a navigation result (nav.ts): selects its tab and shows its view. */
function applyNav(next: Nav): void {
  const fixed = normalize(next, state.tabs);
  if (fixed.activeTab !== state.activeTab) selectTab(fixed.activeTab);
  const toHome = fixed.activeView === 'home' && state.activeView !== 'home';
  setState({ activeView: fixed.activeView });
  if (toHome) void loadRecentSessions();
}

/** Makes `key` the active tab and shows the chat. */
export function activateTab(key: string | null): void {
  if (!key) return applyNav(normalize(navOf(state), state.tabs));
  selectTab(key);
  applyNav(afterOpen(navOf(state), key));
  // Opening a chat from a popup (Workflows, Tác vụ nền, Lịch sử) shows that chat.
  if (state.popup) setState({ popup: null });
}

/** Shows Home; open tabs stay open (NAV-02). */
export function showHome(): void {
  applyNav(homeNav(navOf(state)));
}

/** Opens Workflows, Tác vụ nền or Lịch sử on top of the current view. */
export function openPopup(kind: Exclude<Popup, null>): void {
  setState({ popup: kind });
}

export function closePopup(): void {
  setState({ popup: null });
}

function updateActiveTab(patch: Partial<Tab>): void {
  const key = state.activeTab;
  if (!key) return;
  setState((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));
  selectTab(key);
}

/** Latest root sessions of every project for Home (one read-only `session/list`). */
export async function loadRecentSessions(): Promise<void> {
  if (state.host.status !== 'ready') return;
  // A few more than shown: hidden analysis sessions (LIB-03) are dropped.
  const r = await read<{ sessions: Session[] }>('session/list', { limit: 24 });
  if (!r.ok) return;
  const hidden = hiddenRoots(state);
  const rows = r.result.sessions.filter((x) => (!x.kind || x.kind === 'root') && !state.deleted.includes(x.sessionId) && !isHiddenRoot(x.workspaceRoot, hidden)).slice(0, 12);
  mergeRows(rows);
  const ids = rows.map((x) => x.sessionId);
  if (ids.join() !== state.recentIds.join()) setState({ recentIds: ids.length ? ids : NO_IDS });
}

/** Scope of a chat in `workspace`: general for the general folder (or none), else that folder. */
export function scopeOf(workspace: string | null | undefined): TabScope {
  return !workspace || wsKey(workspace) === wsKey(state.generalDir) ? 'general' : { project: workspace };
}

/**
 * Opens a new draft tab ("Cuộc trò chuyện mới"). Without a scope it takes the
 * active tab's scope, else a general chat (no project, runs in `<data>/general`).
 */
export function newDraft(scope?: TabScope): void {
  const active = state.tabs.find((t) => t.key === state.activeTab);
  const sc: TabScope = scope ?? active?.scope ?? 'general';
  // Reuse an untouched draft tab of the same scope instead of piling them up.
  const reuse = state.tabs.find((t) => !t.sessionId && sameScope(t.scope, sc));
  if (reuse) return activateTab(reuse.key);
  const tab: Tab = { key: newKey(), sessionId: null, workspace: sc === 'general' ? state.generalDir : sc.project, scope: sc, draft: {} };
  setState((s) => ({ tabs: [...s.tabs, tab] }));
  activateTab(tab.key);
  // The general folder exists from the first general chat on (the File Explorer lists it).
  if (sc === 'general') void ensureGeneralDir();
}

/** Creates `<data>/general` if needed (main) and returns its path. */
async function ensureGeneralDir(): Promise<string> {
  const dir = await muse.chat.generalDir();
  if (dir && !samePath(dir, state.generalDir)) {
    setState((s) => ({ generalDir: dir, tabs: s.tabs.map((t) => (t.scope === 'general' && !t.sessionId ? { ...t, workspace: dir } : t)) }));
    if (state.activeTab) selectTab(state.activeTab);
  }
  return dir;
}

/**
 * File Explorer "Tag vào chat": shows the chat of `workspace` (the active tab
 * when it is in that project, else a draft there) and hands the paths to its
 * composer as `@` mention chips.
 */
export function tagIntoChat(workspace: string, paths: string[]): void {
  if (!paths.length) return;
  const cur = state.tabs.find((t) => t.key === state.activeTab);
  if (cur && samePath(cur.workspace, workspace)) activateTab(cur.key);
  else newDraft(scopeOf(workspace));
  const tabKey = state.activeTab;
  if (tabKey) setState({ composerMentions: { paths, nonce: Date.now(), tabKey } });
}

/** Shows or hides the File Explorer sidebar on the right of the chat (saved in userSettings.json). */
export function setExplorerOpen(open: boolean): void {
  if ((state.prefs?.explorerOpen ?? true) !== open) void updatePrefs({ explorerOpen: open });
}

/**
 * Sidebar "File Explorer": shows the chat with the explorer open, for the
 * active tab's project (a new draft in the current/first project when no tab is open).
 */
export function openExplorer(): void {
  if (!state.activeTab || !state.tabs.some((t) => t.key === state.activeTab)) newDraft();
  else activateTab(state.activeTab);
  setExplorerOpen(true);
}

function openTabFor(sessionId: string, workspace: string): void {
  const existing = state.tabs.find((t) => t.sessionId === sessionId);
  if (existing) return activateTab(existing.key);
  const tab: Tab = { key: newKey(), sessionId, workspace, scope: scopeOf(workspace), draft: {} };
  setState((s) => {
    // Insert right after the active tab, like browsers do.
    const i = s.tabs.findIndex((t) => t.key === s.activeTab);
    const tabs = [...s.tabs];
    tabs.splice(i >= 0 ? i + 1 : tabs.length, 0, tab);
    return { tabs };
  });
  activateTab(tab.key);
}

/**
 * Closes a tab. Closing never deletes or stops anything: a running turn keeps
 * running in the CLI, and its view stays cached so reopening shows it again.
 */
export function closeTab(key: string): void {
  const before = state.tabs;
  if (!before.some((t) => t.key === key)) return;
  // Next tab = right neighbour, else left; the last tab closed shows Home (NAV-02).
  const next = afterClose(navOf(state), before, key);
  setState({ tabs: before.filter((t) => t.key !== key) });
  applyNav(next);
}

export function closeOtherTabs(key: string): void {
  setState((s) => ({ tabs: s.tabs.filter((t) => t.key === key) }));
  applyNav({ activeView: state.activeView, activeTab: key });
}

export function moveTab(from: string, to: string): void {
  setState((s) => {
    const tabs = [...s.tabs];
    const a = tabs.findIndex((t) => t.key === from);
    const b = tabs.findIndex((t) => t.key === to);
    if (a < 0 || b < 0) return {};
    const [t] = tabs.splice(a, 1);
    tabs.splice(b, 0, t);
    return { tabs };
  });
}

export function cycleTab(dir: 1 | -1): void {
  const n = state.tabs.length;
  if (!n) return;
  const i = state.tabs.findIndex((t) => t.key === state.activeTab);
  activateTab(state.tabs[(i + dir + n) % n].key);
}

// ---------------------------------------------------------------------------
// Deleting sessions (Muse Desktop's Trash; see main/app-trash.ts)
// ---------------------------------------------------------------------------

function forgetSession(id: string): void {
  setState((s) => {
    const { [id]: _v, ...views } = s.views;
    const wsLists: Record<string, WsList> = {};
    for (const [k, l] of Object.entries(s.wsLists)) wsLists[k] = { ...l, ids: l.ids.filter((x) => x !== id) };
    return {
      views,
      wsLists,
      sessions: s.sessions.filter((x) => x.sessionId !== id),
      recentIds: s.recentIds.includes(id) ? s.recentIds.filter((x) => x !== id) : s.recentIds,
      deleted: [...s.deleted, id],
      selection: s.selection ? s.selection.filter((x) => x !== id) : null,
    };
  });
  for (const t of state.tabs.filter((t) => t.sessionId === id)) closeTab(t.key);
}

/**
 * Moves sessions to Muse Desktop's Trash after confirmation (deleted for good
 * after 7 days). Sessions held by this desktop host are released first by
 * restarting the host (an orderly shutdown: the CLI closes them normally);
 * sessions open in another muse process (e.g. a terminal) are refused.
 */
export function confirmDeleteSessions(ids: string[]): void {
  const rows = ids.map((id) => state.sessions.find((s) => s.sessionId === id)).filter((s): s is Session => !!s);
  if (!rows.length) return;
  if (state.prefs?.runtime === 'docker') {
    toast('Session nằm trong volume muse-data của container Docker, nên Desktop không xoá được khi chạy CLI trên Docker. Chuyển về "CLI trên máy tính" để xoá session của máy này.', 'error');
    return;
  }
  const running = rows.filter((r) => r.status === 'running' || state.views[r.sessionId]?.activeTurnId);
  if (running.length) {
    toast('Không thể xoá session đang chạy. Hãy dừng lượt chat trước.', 'error');
    return;
  }
  const heldHere = rows.some((r) => state.views[r.sessionId]?.mode === 'live' || r.status === 'idle');
  const anyRunning = Object.values(state.views).some((v) => v.mode === 'live' && v.activeTurnId);
  if (heldHere && anyRunning) {
    toast('Có session khác đang chạy trên Desktop. Chờ xong rồi xoá lại (cần khởi động lại kết nối CLI để giải phóng session).', 'error');
    return;
  }
  const names = rows.slice(0, 8).map((r) => {
    const t = r.name || r.title || r.firstUserPrompt || r.sessionId;
    return t.length > 70 ? t.slice(0, 68) + '…' : t;
  });
  if (rows.length > 8) names.push(`… và ${rows.length - 8} session khác`);
  confirmAction({
    title: rows.length === 1 ? 'Xoá session' : `Xoá ${rows.length} session`,
    risk: 'write',
    body:
      'Thư mục của session (log hội thoại, file của subagent) sẽ được chuyển vào Thùng rác của Muse Desktop, tự xoá vĩnh viễn sau 7 ngày. ' +
      'Trong 7 ngày đó bạn khôi phục được từ mục Thùng rác ở sidebar. ' +
      'Muse CLI không có lệnh xoá riêng; khi session nằm trong Thùng rác, CLI không thấy nó (kể cả muse resume trong terminal).' +
      (heldHere ? ' Desktop sẽ khởi động lại kết nối tới Muse CLI trước để giải phóng session đang mở.' : ''),
    details: names,
    confirmLabel: 'Chuyển vào Thùng rác',
    danger: true,
    onConfirm: () => deleteSessions(rows, heldHere),
  });
}

async function deleteSessions(rows: Session[], restartFirst: boolean): Promise<void> {
  if (restartFirst) await muse.host.restart();
  let ok = 0;
  const failed: string[] = [];
  for (const r of rows) {
    if (!r.path) {
      failed.push('Session tạm (không có log trên đĩa).');
      continue;
    }
    const v = state.views[r.sessionId];
    const firstMessage = v ? v.order.map((k) => v.items[k]).find((i) => i?.kind === 'userMessage')?.text : undefined;
    const title = previewText(r, state.previews[r.sessionId]) ?? firstMessage ?? '';
    const res = await muse.sessions.trash({ sessionId: r.sessionId, logPath: r.path, title, workspaceRoot: r.workspaceRoot || '' });
    if (res.ok || res.reason === 'notFound') {
      ok++;
      forgetSession(r.sessionId);
    } else failed.push(res.error || res.reason || 'lỗi');
  }
  setState({ selection: null });
  if (ok) toast(ok === 1 ? 'Đã chuyển session vào Thùng rác (tự xoá vĩnh viễn sau 7 ngày).' : `Đã chuyển ${ok} session vào Thùng rác (tự xoá vĩnh viễn sau 7 ngày).`, 'ok');
  if (failed.length) toast(`Không xoá được ${failed.length} session: ${[...new Set(failed)].join(' ')}`, 'error');
  void loadTrash();
}

// ---------------------------------------------------------------------------
// Thùng rác popup
// ---------------------------------------------------------------------------

export async function loadTrash(): Promise<void> {
  setState((s) => ({ trash: { ...s.trash, loading: true, error: undefined } }));
  try {
    const r = await muse.trash.list();
    setState({ trash: { entries: r.entries, loaded: true, loading: false, error: r.error } });
  } catch (e) {
    setState((s) => ({ trash: { ...s.trash, loaded: true, loading: false, error: e instanceof Error ? e.message : String(e) } }));
  }
}

let restartPending: ReturnType<typeof setInterval> | null = null;

/**
 * Restarts the CLI host as soon as no open chat has a turn running (the CLI
 * rebuilds its session index on start). `onHostReady` reloads the lists.
 */
export function restartWhenIdle(): void {
  if (restartPending) return;
  const tryNow = () => {
    if (anyTurnRunning() || state.host.status !== 'ready') return false;
    if (restartPending) clearInterval(restartPending);
    restartPending = null;
    void muse.host.restart();
    return true;
  };
  if (tryNow()) return;
  restartPending = setInterval(tryNow, 2000);
}

/** Moves a chat back from the Trash; if the CLI does not know it again yet, restarts the host when idle. */
export async function restoreFromTrash(entry: TrashEntry): Promise<boolean> {
  const r = await muse.trash.restore(entry.id);
  if (!r.ok) {
    toast(`Không khôi phục được: ${r.error || r.reason || 'lỗi'}`, 'error');
    void loadTrash();
    return false;
  }
  setState((s) => ({ deleted: s.deleted.filter((id) => id !== entry.sessionId), trash: { ...s.trash, entries: s.trash.entries.filter((e) => e.id !== entry.id) } }));
  void loadTrash();
  if (state.host.status !== 'ready') {
    toast('Đã khôi phục cuộc trò chuyện. Nó hiện lại khi Muse CLI kết nối.', 'ok');
    return true;
  }
  // The CLI reads the folder by id at once, but its list index may catch up a moment later
  // (a host started while the chat was in the Trash); a host restart rebuilds it otherwise.
  const check = await read('session/read', { sessionId: entry.sessionId, excludeItems: true });
  const known = !(!check.ok && check.error.data?.kind === 'sessionNotFound') && (await listedAgain(entry));
  if (!known) {
    toast('Đã khôi phục cuộc trò chuyện. Muse CLI cần khởi động lại để thấy lại nó; Desktop sẽ khởi động lại khi không có lượt chat nào đang chạy.', 'ok');
    restartWhenIdle();
  } else {
    toast('Đã khôi phục cuộc trò chuyện.', 'ok');
    await refreshSessions();
    void loadRecentSessions();
  }
  return true;
}

/** Whether `session/list` (scoped to the chat's folder) shows the restored session again, within a few seconds. */
async function listedAgain(entry: TrashEntry): Promise<boolean> {
  const root = entry.scope.kind === 'general' ? state.generalDir : entry.scope.path;
  for (let i = 0; i < 10; i++) {
    const r = await read<{ sessions: Session[] }>('session/list', { limit: 100, ...(root ? { workspaceRoot: root } : {}) });
    if (r.ok && r.result.sessions.some((s) => s.sessionId === entry.sessionId)) return true;
    await new Promise((res) => setTimeout(res, 600));
  }
  return false;
}

const trashTitle = (e: TrashEntry) => {
  const t = e.title.trim() || 'Cuộc trò chuyện không tên';
  return t.length > 70 ? t.slice(0, 68) + '…' : t;
};

/** "Xoá vĩnh viễn" of one entry: always confirmed, and the confirmation says it cannot be undone. */
export function confirmPurgeTrash(entry: TrashEntry): void {
  confirmAction({
    title: 'Xoá vĩnh viễn cuộc trò chuyện',
    risk: 'write',
    body: 'Thư mục của session (log hội thoại, file của subagent) sẽ bị xoá khỏi đĩa. Dữ liệu này không khôi phục được.',
    details: [trashTitle(entry)],
    confirmLabel: 'Xoá vĩnh viễn',
    danger: true,
    onConfirm: async () => {
      const r = await muse.trash.purge(entry.id);
      if (r.ok) toast('Đã xoá vĩnh viễn cuộc trò chuyện.', 'ok');
      else toast(`Không xoá được: ${r.error || 'lỗi'}`, 'error');
      await loadTrash();
    },
  });
}

/** "Dọn sạch thùng rác": every entry, same confirmation. */
export function confirmEmptyTrash(): void {
  const entries = state.trash.entries;
  if (!entries.length) return;
  const names = entries.slice(0, 8).map(trashTitle);
  if (entries.length > 8) names.push(`… và ${entries.length - 8} cuộc trò chuyện khác`);
  confirmAction({
    title: `Dọn sạch thùng rác (${entries.length})`,
    risk: 'write',
    body: `${entries.length} cuộc trò chuyện trong Thùng rác sẽ bị xoá khỏi đĩa. Dữ liệu này không khôi phục được.`,
    details: names,
    confirmLabel: 'Xoá vĩnh viễn tất cả',
    danger: true,
    onConfirm: async () => {
      const r = await muse.trash.empty();
      const n = r.details?.length ?? 0;
      if (n) toast(`Đã xoá vĩnh viễn ${n} cuộc trò chuyện.`, 'ok');
      if (!r.ok) toast(r.error || 'Không dọn được Thùng rác.', 'error');
      await loadTrash();
    },
  });
}

// ---------------------------------------------------------------------------
// Thư viện popup (LIB-01)
// ---------------------------------------------------------------------------

/** Reads the Library with `filter` (default: the one in use) and keeps the filter for later reloads. */
export async function loadLibrary(filter: LibraryFilter = state.library.filter): Promise<void> {
  setState((s) => ({ library: { ...s.library, filter, loading: true, error: undefined } }));
  try {
    const r = await muse.library.list(filter);
    // A newer filter may have been applied meanwhile; only the latest result counts.
    if (state.library.filter !== filter) return;
    setState((s) => ({ library: { ...s.library, items: r.items, tags: r.tags, loaded: true, loading: false, error: r.error } }));
  } catch (e) {
    setState((s) => ({ library: { ...s.library, loaded: true, loading: false, error: e instanceof Error ? e.message : String(e) } }));
  }
}

const ipcError = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

function reportLibraryAdd(r: LibraryAddResult): LibraryItem[] {
  if (r.canceled) return [];
  if (r.added) toast(r.added === 1 && r.items.length === 1 ? `Đã thêm ${r.items[0].name} vào Thư viện.` : `Đã thêm ${r.added} file vào Thư viện.`, 'ok');
  if (r.existing) toast(r.existing === 1 && !r.added ? 'File này đã có trong Thư viện (cùng nội dung), không tạo bản trùng.' : `${r.existing} file đã có trong Thư viện (cùng nội dung), không tạo bản trùng.`);
  if (r.errors.length) toast(`Không thêm được: ${r.errors.slice(0, 3).join(' ')}${r.errors.length > 3 ? ` (và ${r.errors.length - 3} lỗi khác)` : ''}`, 'error');
  void loadLibrary();
  return r.items;
}

/** "Thêm file…": the dialog opens in main; returns the added (or already present) items. */
export async function addLibraryFromDialog(): Promise<LibraryItem[]> {
  try {
    return reportLibraryAdd(await muse.library.addFromDialog());
  } catch (e) {
    toast(`Không thêm được file: ${ipcError(e)}`, 'error');
    return [];
  }
}

/** Files dropped on the Library (local paths of the dropped File objects). */
export async function addLibraryFiles(files: File[]): Promise<LibraryItem[]> {
  const paths = files.map((f) => muse.fs.pathForFile(f)).filter((p): p is string => !!p);
  if (!paths.length) {
    toast('Chỉ thả được file trên máy vào Thư viện.', 'error');
    return [];
  }
  try {
    return reportLibraryAdd(await muse.library.addPaths(paths));
  } catch (e) {
    toast(`Không thêm được file: ${ipcError(e)}`, 'error');
    return [];
  }
}

export async function renameLibraryItem(item: LibraryItem, name: string): Promise<boolean> {
  const next = name.trim();
  if (!next || next === item.name) return false;
  const r = await muse.library.rename(item.id, next);
  if (!r.ok) toast(`Không đổi tên được: ${r.error || 'lỗi'}`, 'error');
  await loadLibrary();
  return r.ok;
}

export async function setLibraryTags(item: LibraryItem, tags: string[]): Promise<boolean> {
  const r = await muse.library.setTags(item.id, tags);
  if (!r.ok) toast(`Không lưu được tag: ${r.error || 'lỗi'}`, 'error');
  await loadLibrary();
  return r.ok;
}

/** "Xoá" of a Library file: confirmed; main refuses while a chat references it. */
export function confirmRemoveLibraryItem(item: LibraryItem, onRemoved?: () => void): void {
  if (item.refs > 0) {
    toast(`Không xoá được ${item.name}: file đang được ${item.refs} lượt chat dùng.`, 'error');
    return;
  }
  confirmAction({
    title: 'Xoá file khỏi Thư viện',
    risk: 'write',
    body: 'File và ảnh thu nhỏ của nó sẽ bị xoá khỏi Thư viện của Muse Desktop. File gốc trên máy (nếu còn) không bị đụng tới.',
    details: [item.name],
    confirmLabel: 'Xoá',
    danger: true,
    onConfirm: async () => {
      const r = await muse.library.remove(item.id);
      if (r.ok) {
        toast(`Đã xoá ${item.name} khỏi Thư viện.`, 'ok');
        onRemoved?.();
      } else toast(`Không xoá được: ${r.error || 'lỗi'}`, 'error');
      await loadLibrary();
    },
  });
}

// ---------------------------------------------------------------------------
// Attachment analysis (LIB-03)
// ---------------------------------------------------------------------------

/** Folders whose sessions never show in the sidebar, Lịch sử or Home: the analysis folder. */
export function hiddenRoots(s: State): string[] {
  return s.analysisDir ? [s.analysisDir] : [];
}

/** One analysis in flight: its hidden session, the version being produced, and the reply seen so far. */
interface AnalysisRunState {
  analysisId: string;
  itemId: string;
  name: string;
  /** Text of the last completed agent message seen live (fallback when session/read has none). */
  lastText: string | null;
  /** Resolves once turn/start answered and the run facts were recorded. */
  started: Promise<void>;
  markStarted: () => void;
  settled: boolean;
}

/** Hidden analysis sessions by session id. */
const analysisRuns = new Map<string, AnalysisRunState>();

/** Reads every version of an item's analysis (no model use). */
export async function loadAnalysis(itemId: string): Promise<AnalysisHistory | null> {
  try {
    const h = await muse.analysis.history(itemId);
    setState((s) => ({ analyses: { ...s.analyses, [itemId]: h } }));
    return h;
  } catch {
    return null;
  }
}

/**
 * "Phân tích" / "Phân tích lại" of a Library file: always confirmed with the
 * model badge first (it uses quota). Only images and videos (what a chat turn
 * can carry, src/shared/attachments.ts).
 */
export function confirmAnalyze(item: LibraryItem): void {
  const part = partFor(item);
  if (!part.ok) {
    toast(part.reason, 'error');
    return;
  }
  const h = state.analyses[item.id];
  const again = !!h?.versions.length;
  const next = (h?.versions[0]?.version ?? 0) + 1;
  confirmAction({
    title: again ? 'Phân tích lại file' : 'Phân tích file',
    risk: 'read',
    usesModel: true,
    body:
      `Muse Desktop mở một cuộc trò chuyện riêng (không hiện ở sidebar, Lịch sử hay Trang chủ), gửi "${item.name}" kèm một yêu cầu phân tích cố định, ` +
      `rồi lưu câu trả lời thành phiên bản ${next}.${again ? ' Các phiên bản cũ được giữ lại.' : ''} Lượt này dùng model và tính vào mức sử dụng.`,
    details: [`File: ${item.name}`, `Yêu cầu: ${ANALYSIS_PROMPT}`],
    confirmLabel: again ? 'Phân tích lại' : 'Phân tích',
    onConfirm: () => runAnalysis(item),
  });
}

/** After the confirmation: a new version `running`, a hidden session in `<data>/analysis`, one turn with the file. */
async function runAnalysis(item: LibraryItem): Promise<void> {
  const h = state.host;
  if (h.status !== 'ready') {
    toast('Muse CLI chưa sẵn sàng, chưa phân tích được.', 'error');
    return;
  }
  const b = await muse.analysis.begin(item.id, ANALYSIS_PROMPT);
  if (!b.ok) {
    toast(`Không bắt đầu được phân tích: ${b.error}`, 'error');
    void loadAnalysis(item.id);
    return;
  }
  const analysisId = b.analysis.id;
  void loadAnalysis(item.id);
  let sid: string | null = null;
  const broke = async (msg: string) => {
    const run = sid ? analysisRuns.get(sid) : undefined;
    if (run) {
      run.markStarted();
      // The host went away meanwhile: abortAnalyses already settles this run.
      if (run.settled) return;
      run.settled = true;
      analysisRuns.delete(sid!);
    }
    await muse.analysis.fail(analysisId, msg);
    toast(`Phân tích "${item.name}" không thành công: ${msg}`, 'error');
    await loadAnalysis(item.id);
  };
  try {
    const dir = await muse.chat.analysisDir();
    if (dir && !samePath(dir, state.analysisDir)) setState({ analysisDir: dir });
    const modelId = draftDefaults().modelId;
    const s = await act<{ session: Session }>('session/start', { commandId: uuidv7(), workspaceRoot: dir, ...(modelId ? { modelId } : {}) });
    if (!s.ok) return void (await broke(`không tạo được phiên phân tích (${errorText(s.error)})`));
    sid = s.result.session.sessionId;
    let markStarted = () => {};
    const started = new Promise<void>((resolve) => (markStarted = resolve));
    analysisRuns.set(sid, { analysisId, itemId: item.id, name: item.name, lastText: null, started, markStarted, settled: false });
    await muse.analysis.setRun(analysisId, { sessionId: sid, modelId: s.result.session.modelId ?? modelId, cliVersion: h.init.serverInfo?.version || h.cli.version });
    const payload = await muse.library.buildPayload([item.id], sid);
    if (!payload.ok) return void (await broke(payload.error || 'không gửi được file'));
    const t = await act<{ turnId: string }>('turn/start', { commandId: uuidv7(), sessionId: sid, input: [{ type: 'text', text: ANALYSIS_PROMPT }, ...payload.parts] });
    if (!t.ok) return void (await broke(errorText(t.error)));
    await muse.analysis.setRun(analysisId, { sessionId: sid, turnId: t.result.turnId });
    analysisRuns.get(sid)?.markStarted();
  } catch (e) {
    await broke(e instanceof Error ? e.message : String(e));
  }
}

/** Events of a hidden analysis session: remember the reply; the turn's end settles the version. */
function onAnalysisEvent(sessionId: string, run: AnalysisRunState, method: string, p: any): void {
  if (method === 'item/completed' && p.item?.kind === 'agentMessage' && typeof p.item.text === 'string' && p.item.text.trim()) run.lastText = p.item.text;
  else if (method === 'approval/requested' || method === 'userInput/requested') {
    // Nobody sees this session: stop the turn instead of waiting for an answer forever.
    void act('turn/interrupt', { commandId: uuidv7(), sessionId });
    void settleAnalysis(sessionId, run, { failed: 'model muốn chạy công cụ hoặc hỏi lại, phân tích đã dừng.' });
  } else if (method === 'turn/completed') void settleAnalysis(sessionId, run, p);
}

async function settleAnalysis(sessionId: string, run: AnalysisRunState, p: { terminal?: string; error?: { message?: string }; failed?: string }): Promise<void> {
  if (run.settled) return;
  run.settled = true;
  await run.started;
  analysisRuns.delete(sessionId);
  let error = p.failed ?? (p.terminal && p.terminal !== 'completed' ? p.error?.message || `lượt phân tích kết thúc (${p.terminal})` : null);
  if (!error) {
    const text = (await lastAgentText(sessionId)) ?? run.lastText;
    if (text) {
      const r = await muse.analysis.complete(run.analysisId, text);
      if (r.ok) toast(`Đã phân tích xong "${run.name}".`, 'ok');
      else error = r.error || 'không lưu được kết quả';
    } else error = 'không đọc được câu trả lời của model';
  }
  if (error) {
    await muse.analysis.fail(run.analysisId, error);
    toast(`Phân tích "${run.name}" không thành công: ${error}`, 'error');
  }
  await loadAnalysis(run.itemId);
}

/** Text of the last agent message of a session (`session/read`, read-only). */
async function lastAgentText(sessionId: string): Promise<string | null> {
  const r = await read<{ history: SessionHistory; viewCursor: string }>('session/read', { sessionId, excludeItems: false });
  if (!r.ok) return null;
  const v = await foldHistory(sessionId, r.result.history, r.result.viewCursor);
  const items = v.items ?? {};
  for (const id of [...(v.order ?? [])].reverse()) {
    const it = items[id] as (Item & { text?: string }) | undefined;
    if (it?.kind === 'agentMessage' && typeof it.text === 'string' && it.text.trim()) return it.text;
  }
  return null;
}

/** Host gone or restarted: analyses in flight can no longer finish. */
function abortAnalyses(reason: string): void {
  for (const [sid, run] of [...analysisRuns]) void settleAnalysis(sid, run, { failed: reason });
}

/** "Thay file…": confirmed, then main opens the file dialog; the new content makes older analyses stale. */
export function confirmReplaceLibraryContent(item: LibraryItem): void {
  confirmAction({
    title: 'Thay nội dung file',
    risk: 'write',
    body:
      `Chọn file mới cho "${item.name}". Tên, tag và các lượt chat đã gửi file này giữ nguyên; nội dung cũ bị xoá khỏi Thư viện. ` +
      'Các bản phân tích cũ vẫn được giữ và được đánh dấu "cũ" vì không còn khớp nội dung.',
    details: [`File: ${item.name}`, `SHA-256 hiện tại: ${item.sha256.slice(0, 16)}…`],
    confirmLabel: 'Chọn file mới…',
    onConfirm: async () => {
      const r = await muse.library.replaceContent(item.id);
      if (!r.ok) {
        if (!r.canceled) toast(`Không thay được nội dung: ${r.error}`, 'error');
        return;
      }
      toast(r.unchanged ? 'File đã chọn có cùng nội dung, không có gì thay đổi.' : `Đã thay nội dung "${r.item.name}".`, r.unchanged ? 'info' : 'ok');
      await Promise.all([loadLibrary(), loadAnalysis(item.id)]);
    },
  });
}

// ---------------------------------------------------------------------------
// Image viewer and edits (CHAT-03)
// ---------------------------------------------------------------------------

export function openLightbox(sessionId: string, file: MediaFile): void {
  setState({ lightbox: { sessionId, file } });
}

export function closeLightbox(): void {
  setState({ lightbox: null });
}

const bumpImageEdits = () => setState((s) => ({ imageEditsRev: s.imageEditsRev + 1 }));

/** One edit in flight per session (an edit is refused while the session runs a turn). */
interface ImageEditRun {
  versionId: string;
  name: string;
  turnId: string | null;
  /** turn/completed that arrived before turn/start answered (echo is that fast). */
  early: Map<string, any>;
  settled: boolean;
}

const imageEdits = new Map<string, ImageEditRun>();

/**
 * "Sửa ảnh…" in the viewer: always confirmed with the model badge (it uses
 * quota). Refused with the reason when the CLI cannot edit images
 * (imageEditSupport) instead of pretending it worked.
 */
export function confirmImageEdit(sessionId: string, path: string, request: string): void {
  const support = imageEditSupport(state.caps);
  if (!support.ok) {
    toast(`Chưa hỗ trợ sửa ảnh: ${support.reason}`, 'error');
    return;
  }
  const text = request.trim();
  if (!text) {
    toast('Hãy nhập yêu cầu sửa ảnh.', 'error');
    return;
  }
  const name = baseName(path);
  confirmAction({
    title: 'Sửa ảnh',
    risk: 'write',
    usesModel: true,
    body:
      `Muse Desktop gửi "${name}" kèm yêu cầu của bạn trong cuộc trò chuyện này. Muse Image 2 lưu ảnh đã sửa thành một file mới trong thư mục làm việc; ` +
      'file gốc giữ nguyên và Desktop giữ một bản sao để bạn quay lại bản gốc. Lượt này dùng model và tính vào mức sử dụng.',
    details: [`Ảnh: ${path}`, `Yêu cầu: ${text}`],
    confirmLabel: 'Sửa ảnh',
    onConfirm: () => runImageEdit(sessionId, path, text),
  });
}

async function runImageEdit(sessionId: string, path: string, request: string): Promise<void> {
  const h = state.host;
  if (h.status !== 'ready') {
    toast('Muse CLI chưa sẵn sàng, chưa sửa ảnh được.', 'error');
    return;
  }
  if (state.views[sessionId]?.activeTurnId || imageEdits.has(sessionId)) {
    toast('Cuộc trò chuyện này đang có lượt chạy. Hãy chờ xong rồi sửa ảnh.', 'error');
    return;
  }
  if (!(await ensureLive(sessionId))) return;
  const b = await muse.imageVersions.begin(sessionId, path, request);
  if (!b.ok) {
    toast(`Không bắt đầu sửa ảnh được: ${b.error}`, 'error');
    return;
  }
  const name = baseName(path);
  const run: ImageEditRun = { versionId: b.version.id, name, turnId: null, early: new Map(), settled: false };
  imageEdits.set(sessionId, run);
  bumpImageEdits();
  const r = await act<{ turnId: string; disposition: string }>('turn/start', {
    commandId: uuidv7(),
    sessionId,
    input: [{ type: 'text', text: b.text }, b.part],
    displayText: `Sửa ảnh ${name}: ${request}`,
  });
  if (!r.ok) {
    imageEdits.delete(sessionId);
    await muse.imageVersions.fail(b.version.id, errorText(r.error));
    fail(r, 'Không gửi được yêu cầu sửa ảnh');
    bumpImageEdits();
    return;
  }
  run.turnId = r.result.turnId;
  await muse.imageVersions.setRun(b.version.id, { turnId: r.result.turnId, modelId: state.views[sessionId]?.modelId ?? undefined, cliVersion: h.init.serverInfo?.version || h.cli.version });
  const early = run.early.get(r.result.turnId);
  if (early) void settleImageEdit(sessionId, run, early);
  else {
    patchView(sessionId, () => ({ activeTurnId: r.result.turnId, turnError: undefined }));
    toast(`Đang sửa "${name}"…`);
  }
}

/** turn/completed of a session with an edit in flight. */
function onImageEditTurn(p: any): void {
  const run = typeof p?.sessionId === 'string' ? imageEdits.get(p.sessionId) : undefined;
  if (!run || typeof p.turnId !== 'string') return;
  if (run.turnId === null) run.early.set(p.turnId, p);
  else if (run.turnId === p.turnId) void settleImageEdit(p.sessionId, run, p);
}

/** Paths of image/video files the turn's items name (agent text, tool arguments and output; not the request itself). */
async function turnMediaPaths(sessionId: string, turnId: string): Promise<string[]> {
  type Row = Item & { text?: string; args?: string; visibleOutput?: string; turnId?: string | null };
  const v = state.views[sessionId];
  let items: Row[] = v ? (v.order.map((id) => v.items[id]) as Row[]) : [];
  if (!items.some((it) => it?.turnId === turnId)) {
    const r = await read<{ history: SessionHistory; viewCursor: string }>('session/read', { sessionId, excludeItems: false });
    if (r.ok) {
      const f = await foldHistory(sessionId, r.result.history, r.result.viewCursor);
      items = (f.order ?? []).map((id) => f.items?.[id]) as Row[];
    }
  }
  const text = items
    .filter((it) => it && it.turnId === turnId && it.kind !== 'userMessage')
    .map((it) => [it.text, it.args, it.visibleOutput].filter(Boolean).join('\n'))
    .join('\n');
  return extractMediaPaths(text, 20);
}

async function settleImageEdit(sessionId: string, run: ImageEditRun, p: { turnId?: string; terminal?: string; error?: { message?: string }; failed?: string }): Promise<void> {
  if (run.settled) return;
  run.settled = true;
  imageEdits.delete(sessionId);
  const broke = p.failed ?? (p.terminal && p.terminal !== 'completed' ? `lượt sửa ảnh kết thúc (${p.terminal})${p.error?.message ? `: ${p.error.message}` : ''}` : null);
  if (broke || !run.turnId) {
    await muse.imageVersions.fail(run.versionId, broke || 'không rõ lượt sửa ảnh');
    toast(`Sửa "${run.name}" không thành công: ${broke || 'không rõ lượt sửa ảnh'}`, 'error');
  } else {
    const r = await muse.imageVersions.complete(run.versionId, await turnMediaPaths(sessionId, run.turnId));
    if (!r.ok || !r.version) toast(`Không ghi được kết quả sửa ảnh: ${r.error || 'lỗi'}`, 'error');
    else if (r.version.status === 'done') toast(`Đã tạo bản sửa của "${run.name}": ${baseName(r.version.resultPath || '')}. Ảnh gốc giữ nguyên.`, 'ok');
    else toast(`Muse không tạo ảnh mới cho "${run.name}". Ảnh gốc giữ nguyên.`, 'info');
  }
  bumpImageEdits();
}

/** Host gone or restarted: edits in flight can no longer settle from their turn. */
function abortImageEdits(reason: string): void {
  for (const [sid, run] of [...imageEdits]) void settleImageEdit(sid, run, { failed: reason });
}

/** A Library item as a composer chip (LIB-02): the turn references it, main builds the part at send time. */
export interface AttachmentRef {
  attachmentId: string;
  name: string;
  mime: string;
  kind: LibraryItem['kind'];
  size: number;
  /** "Kèm phân tích" (LIB-03, off by default): the file's current analysis goes into the turn text. */
  withAnalysis?: boolean;
}

export const toAttachment = (i: LibraryItem): AttachmentRef => ({ attachmentId: i.id, name: i.name, mime: i.mime, kind: i.kind, size: i.size });

/** "Từ Thư viện…" of the composer of tab `tabKey`: the Library in picker mode. */
export function openLibraryPicker(tabKey: string | null): void {
  if (!tabKey) return;
  setState({ libraryPickFor: tabKey, popup: 'libraryPick' });
}

/** The picker's "Đính kèm": hands the items to the composer that opened it. */
export function pickFromLibrary(items: LibraryItem[]): void {
  const tabKey = state.libraryPickFor;
  setState({ popup: null, libraryPickFor: null, ...(tabKey && items.length ? { composerAttach: { items: items.map(toAttachment), nonce: Date.now(), tabKey } } : {}) });
}

export function setSelection(sel: string[] | null): void {
  setState({ selection: sel });
}

export function toggleSelected(id: string): void {
  setState((s) => {
    const cur = s.selection || [];
    return { selection: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
  });
}

export async function updatePrefs(patch: Partial<DesktopPrefs>): Promise<void> {
  const next = await muse.prefs.set(patch);
  setState({ prefs: next });
}

// ---------------------------------------------------------------------------
// Opening sessions
// ---------------------------------------------------------------------------

/** Opens a session in a tab (focuses it if already open), read-only at first. */
export async function openSession(id: string): Promise<void> {
  const row = state.sessions.find((s) => s.sessionId === id);
  openTabFor(id, row?.workspaceRoot || state.project);
  await loadView(id);
}

/**
 * Loads a session view with `session/read` (no lease, no load, no record).
 * `refresh`: re-read a view already shown, keeping its content until the new one arrives.
 * `keepMode`: a live view stays live (the session is still loaded here; used to re-sync, not after a host change).
 * A snapshot carries no approval/input payloads, so a re-sync keeps the cards
 * shown and, for a live view, re-pulls `approval/listPending`.
 * `onRead`: called with the read's `viewCursor` as soon as `session/read` answers.
 */
async function loadView(id: string, refresh = false, keepMode = false, onRead?: (viewCursor: string) => void): Promise<void> {
  const existing = state.views[id];
  if (existing && !existing.error && !refresh) return;
  if (!existing || existing.error) setState((s) => ({ views: { ...s.views, [id]: emptyView(id, 'read') } }));
  const r = await read<{ session: Session; history: SessionHistory; viewCursor: string; lastTurn?: LastTurn }>('session/read', { sessionId: id, excludeItems: false });
  if (!r.ok) {
    // A refresh that fails keeps what was shown, with a note.
    if (refresh && existing && !existing.error)
      patchView(id, () => ({ historyNote: `${keepMode ? 'Không đồng bộ lại được session' : 'Không tải lại được session sau khi kết nối lại'}: ${errorText(r.error)}` }));
    else patchView(id, () => ({ loading: false, error: errorText(r.error) }));
    return;
  }
  onRead?.(r.result.viewCursor);
  const folded = await foldHistory(id, r.result.history, r.result.viewCursor);
  upsertSessionRow(r.result.session);
  // Restored tabs may predate the row lookup; fix their workspace.
  if (r.result.session.workspaceRoot) {
    setState((s) => ({ tabs: s.tabs.map((t) => (t.sessionId === id && !t.workspace ? { ...t, workspace: r.result.session.workspaceRoot! } : t)) }));
  }
  patchView(id, (cur) => ({
    ...sessionFacts(r.result.session),
    ...folded,
    ...(keepMode ? { approvals: cur.approvals, inputs: cur.inputs } : {}),
    lastTurn: r.result.lastTurn,
    turnError: r.result.lastTurn?.terminal === 'failed' && r.result.lastTurn.error ? { ...r.result.lastTurn.error, turnId: r.result.lastTurn.turnId } : undefined,
    loading: false,
    mode: keepMode ? cur.mode : 'read',
  }));
  if (keepMode && state.views[id]?.mode === 'live') await pullPending(id);
  indexSessionForRag(id);
}

/** Indexes a session's messages into local FTS5 RAG (MEM-03, zero model calls). */
export function indexSessionForRag(id: string): void {
  const v = state.views[id];
  if (!v || v.loading) return;
  const row = state.sessions.find((s) => s.sessionId === id);
  if (isHiddenRoot(row?.workspaceRoot, state.analysisDir ? [state.analysisDir] : [])) return;
  const messages: RagMessageInput[] = [];
  for (const k of v.order) {
    const it = v.items[k];
    if (!it) continue;
    if (it.kind === 'userMessage' && (it.displayText || it.text)) {
      messages.push({ turnId: it.turnId, role: 'user', text: it.displayText || it.text || '' });
    } else if (it.kind === 'agentMessage' && it.text && it.status === 'completed') {
      messages.push({ turnId: it.turnId, role: 'assistant', text: it.text });
    }
  }
  if (!messages.length) return;
  const ns = ragNamespace(row?.workspaceRoot, state.generalDir);
  const title = row?.name || row?.title || row?.firstUserPrompt || state.previews[id]?.title || state.previews[id]?.firstPrompt || 'Cuộc trò chuyện';
  void muse.rag.indexSession({ sessionId: id, namespace: ns, title, messages });
}

/** Pulls full payloads of anything pending on a loaded session (read-only fold). */
async function pullPending(id: string): Promise<void> {
  const pend = await read<{ approvals: ApprovalRequestParams[]; userInputs: UserInputRequestParams[] }>('approval/listPending', { sessionId: id });
  if (pend.ok) {
    patchView(id, (cur) => ({
      approvals: Object.fromEntries(pend.result.approvals.filter((a) => !isSettled(id, a.approvalId)).map((a) => [a.approvalId, a])),
      inputs: { ...cur.inputs, ...Object.fromEntries(pend.result.userInputs.filter((u) => !isSettled(id, u.userInputId)).map((u) => [u.userInputId, u])) },
    }));
  }
}

/** Re-reads a view already shown (`session/read`, read-only), keeping a live view live. */
export function resyncView(id: string): Promise<void> {
  return state.views[id] ? loadView(id, true, true) : Promise.resolve();
}

/**
 * Loads the session on this desktop host (`session/resume`), which is what the
 * TUI does on `muse resume`. Only called from a user action.
 * `autoRecover: false`: a crashed session is loaded without the CLI continuing
 * its interrupted turn (experimental `session/resume.autoRecover`), for
 * actions promised not to use the model (pause/cancel a workflow).
 */
export async function ensureLive(id: string, opts: { autoRecover?: false } = {}): Promise<boolean> {
  const v = state.views[id];
  if (v?.mode === 'live') return true;
  if (!v) setState((s) => ({ views: { ...s.views, [id]: emptyView(id, 'read') } }));
  const r = await act<{ session: Session; history: SessionHistory; viewCursor: string; lastTurn?: LastTurn }>('session/resume', {
    commandId: uuidv7(),
    sessionId: id,
    history: 'auto',
    ...(opts.autoRecover === false ? { autoRecover: false } : {}),
  });
  if (!r.ok) {
    fail(r, 'Không thể tiếp tục session');
    patchView(id, () => ({ loading: false }));
    return false;
  }
  const folded = await foldHistory(id, r.result.history, r.result.viewCursor);
  upsertSessionRow(r.result.session);
  patchView(id, (cur) => ({
    ...sessionFacts(r.result.session),
    ...(folded.order && folded.order.length ? folded : { viewCursor: r.result.viewCursor }),
    lastTurn: r.result.lastTurn ?? cur.lastTurn,
    loading: false,
    mode: 'live',
    error: undefined,
  }));
  await applyAutoApprove(id);
  await pullPending(id);
  return true;
}

async function startNewSession(override: Draft = {}): Promise<string | null> {
  const tab = state.tabs.find((t) => t.key === state.activeTab);
  // A chat without a project runs in <data>/general (created now if needed).
  const general = tab ? tab.scope === 'general' : !state.project;
  const workspaceRoot = general ? await ensureGeneralDir() : state.project;
  if (!workspaceRoot) {
    toast('Không xác định được thư mục làm việc của cuộc trò chuyện.', 'error');
    return null;
  }
  const d = { ...draftDefaults(), ...state.draft, ...override };
  const params: Record<string, unknown> = { commandId: uuidv7(), workspaceRoot };
  if (d.modelId) params.modelId = d.modelId;
  if (d.profileId) params.permissionProfile = d.profileId;
  const r = await act<{ session: Session; viewCursor: string }>('session/start', params);
  if (!r.ok) {
    fail(r, 'Không tạo được session');
    return null;
  }
  const s = r.result.session;
  const view: SessionView = { ...emptyView(s.sessionId, 'live'), ...sessionFacts(s), loading: false, viewCursor: r.result.viewCursor, effort: d.effort ?? null };
  setState((st) => ({ views: { ...st.views, [s.sessionId]: view } }));
  // The draft tab becomes this session's tab.
  if (state.activeTab) updateActiveTab({ sessionId: s.sessionId, workspace: workspaceRoot, draft: {} });
  else openTabFor(s.sessionId, workspaceRoot);
  upsertSessionRow(s);
  if (d.effort) {
    const e = await act('session/setReasoningEffort', { commandId: uuidv7(), sessionId: s.sessionId, reasoningEffort: d.effort });
    if (e.ok) patchView(s.sessionId, () => ({ effort: d.effort }));
  }
  await applyAutoApprove(s.sessionId);
  return s.sessionId;
}

/**
 * Model and effort a new session starts with: the user's Desktop defaults
 * (muse-spark-1.3 / medium unless changed), when the catalog serves that model.
 */
export function draftDefaults(): Draft {
  const p = state.prefs;
  if (!p) return {};
  const out: Draft = {};
  const models = state.models?.models;
  if (p.defaultModel && (!models || models.some((m) => m.modelId === p.defaultModel))) out.modelId = p.defaultModel;
  if (p.defaultEffort) out.effort = p.defaultEffort as ReasoningEffort;
  return out;
}

/** With "Tự động cho phép" on, a session this app loads stops asking for tool approvals. */
async function applyAutoApprove(sessionId: string): Promise<void> {
  if (!state.prefs?.autoApprove) return;
  const v = state.views[sessionId];
  if (v?.approvalMode === 'allowAll') return;
  const r = await act('session/setApprovalMode', { commandId: uuidv7(), sessionId, mode: 'allowAll' });
  if (r.ok) patchView(sessionId, () => ({ approvalMode: 'allowAll' }));
  else fail(r, 'Không bật được chế độ tự động cho phép');
}

/** Turning auto-approve on needs an explicit, ticked confirmation; turning it off applies directly. */
export function requestAutoApprove(on: boolean): void {
  const p = state.prefs;
  if (!p) return;
  const wider = on ? widening({ ...p.hostFlags, autoApprove: p.autoApprove }, { ...p.hostFlags, autoApprove: true }) : null;
  if (!wider) {
    void setAutoApprove(on);
    return;
  }
  confirmAction({
    title: 'Bật tự động cho phép',
    risk: wider.risk,
    danger: true,
    body: 'Mọi session Desktop đang mở và mở sau này chuyển sang chế độ allowAll. Câu hỏi của Muse vẫn hiện như bình thường. Tắt lại bất cứ lúc nào trong Cài đặt ▸ Quyền & Sandbox.',
    permissions: wider.reasons,
    acknowledge: wider.acknowledge,
    confirmLabel: 'Bật tự động cho phép',
    onConfirm: () => setAutoApprove(true),
  });
}

/** Turns auto-approve on/off and applies it to every session loaded here. */
export async function setAutoApprove(on: boolean): Promise<void> {
  await updatePrefs({ autoApprove: on });
  const live = Object.values(state.views).filter((v) => v.mode === 'live');
  for (const v of live) {
    if (on) await applyAutoApprove(v.sessionId);
    else if (v.approvalMode === 'allowAll') {
      // Back to the CLI's default mode (`--approval-mode on-request`).
      const r = await act('session/setApprovalMode', { commandId: uuidv7(), sessionId: v.sessionId, mode: 'onRequest' });
      if (r.ok) patchView(v.sessionId, () => ({ approvalMode: 'onRequest' }));
    }
  }
  toast(on ? 'Đã bật tự động cho phép: Muse không hỏi trước khi chạy công cụ.' : 'Đã tắt tự động cho phép.', on ? 'info' : 'ok');
}

// ---------------------------------------------------------------------------
// Turns
// ---------------------------------------------------------------------------

export interface SendOptions {
  skill?: { selector: string; args?: string };
  displayText?: string;
  /** Project-relative paths from File Explorer; folders end with `/`. Sent as `@path` mentions. */
  mentions?: string[];
  /** The text came from voice input (auto mode treats it as `voice`). */
  fromVoice?: boolean;
  /** Composed `<muse-desktop-context>` block prepended on the first turn (MEM-01). */
  contextBlock?: string;
}

/**
 * Sends one turn. `attachments` are Library items (LIB-02): once the session
 * exists, main builds their parts (`library:buildPayload`: re-hash, image
 * inline, video via `media/upload`), then `turn/start`, then the references
 * are recorded per (session, turn).
 */
const sentAnalyses = new SentAttachmentTracker();

export async function sendPrompt(text: string, attachments: AttachmentRef[], opts: SendOptions = {}): Promise<boolean> {
  const mentions = opts.mentions || [];
  const images = attachments.filter((a) => a.kind === 'image').length;
  const videos = attachments.filter((a) => a.kind === 'video').length;
  // "Tự động": choose model + effort for this input before the turn.
  const am = state.prefs?.autoModel;
  const autoPick =
    am?.enabled && !opts.skill
      ? pickAuto(classifyInput({ text, images, videos, mentions: mentions.length, fromVoice: !!opts.fromVoice }), am.rules, state.models, {
          model: state.prefs?.defaultModel || '',
          effort: state.prefs?.defaultEffort || 'medium',
        })
      : null;
  let applied = false;
  let id = state.activeId;
  if (!id) {
    id = await startNewSession(autoPick?.modelId ? { modelId: autoPick.modelId } : {});
    applied = !!autoPick?.modelId;
  } else if (!(await ensureLive(id))) return false;
  if (!id) return false;
  const v = state.views[id];
  if (autoPick && state.activeId === id && !applied) {
    // Switch model only between turns; a queued turn keeps the current one.
    if (autoPick.modelId && !v?.activeTurnId && autoPick.modelId !== v?.modelId) {
      const m = state.models?.models.find((x) => x.modelId === autoPick.modelId);
      const sm = await act('session/setModel', { commandId: uuidv7(), sessionId: id, model: { modelId: autoPick.modelId, ...(m ? { providerId: m.providerId, profileId: m.profileId } : {}) } });
      if (sm.ok) {
        patchView(id, () => ({ modelId: autoPick.modelId }));
        applied = true;
      } else fail(sm, 'Tự động: không đổi được model');
    } else applied = !!autoPick.modelId && autoPick.modelId === v?.modelId;
  }
  const input: any[] = [];
  if (opts.skill) input.push({ type: 'skill', selector: opts.skill.selector, ...(opts.skill.args ? { arguments: opts.skill.args } : {}) });
  // `@relative/path` is the CLI's mention syntax (TurnInputPart: mentions are text).
  const mentioned = mentions.length ? `${mentions.map((m) => '@' + m).join(' ')} ${text}`.trim() : text;
  // "Kèm phân tích": the current (not stale) analysis of each chip that has the toggle on (LIB-03).
  // TOK-01: skip re-injecting unchanged analysis blocks already sent in this session.
  const blocks: Array<{ name: string; content: string }> = [];
  const newlySent: Array<{ id: string; key: string }> = [];
  for (const a of attachments.filter((x) => x.withAnalysis)) {
    const cur = (await loadAnalysis(a.attachmentId))?.current;
    if (cur?.content && !cur.stale) {
      const vKey = `${cur.sha256}:${cur.version}`;
      if (sentAnalyses.hasSent(id, a.attachmentId, vKey)) continue;
      blocks.push({ name: a.name, content: cur.content });
      newlySent.push({ id: a.attachmentId, key: vKey });
    } else toast(`"${a.name}" không còn bản phân tích hiện hành, gửi file không kèm phân tích.`, 'info');
  }
  const withAna = withAnalyses(mentioned, blocks);
  const fullText = opts.contextBlock ? (withAna ? `${opts.contextBlock}\n\n${withAna}` : opts.contextBlock) : withAna;
  if (fullText && !opts.skill) input.push({ type: 'text', text: fullText });
  const attachmentIds = attachments.map((a) => a.attachmentId);
  if (attachmentIds.length) {
    const payload = await muse.library.buildPayload(attachmentIds, id);
    if (!payload.ok) {
      toast(`Không gửi được file đính kèm: ${payload.error || 'lỗi'}`, 'error');
      return false;
    }
    input.push(...payload.parts);
  }
  if (!input.length) return false;
  const params: Record<string, unknown> = { commandId: uuidv7(), sessionId: id, input };
  if (opts.displayText) params.displayText = opts.displayText;
  if (autoPick) params.reasoningEffort = autoPick.effort;
  if (v?.activeTurnId) params.ifBusy = 'queue';
  const r = await act<{ turnId: string; disposition: string }>('turn/start', params);
  if (!r.ok) {
    fail(r, 'Không gửi được');
    return false;
  }
  for (const s of newlySent) sentAnalyses.markSent(id, s.id, s.key);
  if (attachmentIds.length) {
    const refs = await muse.library.addRefs(attachmentIds, id, r.result.turnId);
    if (!refs.ok) toast(`Đã gửi, nhưng không ghi được tham chiếu Thư viện: ${refs.error || 'lỗi'}`, 'error');
  }
  if (autoPick) {
    const info: AutoTurn = { kind: autoPick.kind, modelId: applied ? autoPick.modelId : state.views[id]?.modelId ?? null, effort: autoPick.effort, applied };
    patchView(id!, (cur) => ({ autoPicks: { ...(cur.autoPicks || {}), [r.result.turnId]: info } }));
  }
  if (r.result.disposition === 'queued') {
    patchView(id, (cur) => ({ queued: [...cur.queued, { turnId: r.result.turnId, commandId: params.commandId as string, displayText: text }] }));
    toast('Đã xếp hàng: sẽ chạy sau lượt hiện tại.');
  } else {
    patchView(id, () => ({ activeTurnId: r.result.turnId, turnError: undefined }));
  }
  return true;
}

export async function steer(text: string): Promise<void> {
  const id = state.activeId;
  const v = id ? state.views[id] : undefined;
  if (!id || !v?.activeTurnId) return;
  const r = await act('turn/steer', { commandId: uuidv7(), sessionId: id, expectedTurnId: v.activeTurnId, input: [{ type: 'text', text }] });
  fail(r, 'Không chèn được vào lượt đang chạy');
}

export async function runUserShell(cmd: string): Promise<void> {
  let id = state.activeId;
  if (!id) id = await startNewSession();
  else if (!(await ensureLive(id))) return;
  if (!id) return;
  const shell = methodSupport(state.caps, 'session/userShell');
  if (!shell.available) {
    toast(`Không chạy được lệnh: ${shell.reason}`, 'error');
    return;
  }
  fail(await act('session/userShell', { commandId: uuidv7(), sessionId: id, commandText: cmd }), 'Không chạy được lệnh');
}

export async function interrupt(): Promise<void> {
  const id = state.activeId;
  const v = id ? state.views[id] : undefined;
  if (!id || !v) return;
  fail(await act('turn/interrupt', { commandId: uuidv7(), sessionId: id, ...(v.activeTurnId ? { turnId: v.activeTurnId } : {}) }), 'Không dừng được');
}

export async function unqueue(turnId: string): Promise<void> {
  const id = state.activeId;
  if (!id) return;
  const r = await act('turn/unqueue', { commandId: uuidv7(), sessionId: id, turnId });
  if (r.ok) patchView(id, (v) => ({ queued: v.queued.filter((q) => q.turnId !== turnId) }));
  else fail(r, 'Không rút lại được');
}

// ---------------------------------------------------------------------------
// Session-level commands
// ---------------------------------------------------------------------------

export async function setModel(modelId: string): Promise<void> {
  const m = state.models?.models.find((x) => x.modelId === modelId);
  const id = state.activeId;
  if (!id) {
    updateActiveTab({ draft: { ...state.draft, modelId } });
    return;
  }
  if (!(await ensureLive(id))) return;
  const r = await act('session/setModel', { commandId: uuidv7(), sessionId: id, model: { modelId, ...(m ? { providerId: m.providerId, profileId: m.profileId } : {}) } });
  if (r.ok) patchView(id, () => ({ modelId }));
  else fail(r, 'Không đổi được model');
}

export async function setEffort(effort: ReasoningEffort): Promise<void> {
  const id = state.activeId;
  if (!id) {
    updateActiveTab({ draft: { ...state.draft, effort } });
    return;
  }
  if (!(await ensureLive(id))) return;
  const r = await act('session/setReasoningEffort', { commandId: uuidv7(), sessionId: id, reasoningEffort: effort });
  if (r.ok) patchView(id, () => ({ effort }));
  else fail(r, 'Không đổi được mức suy luận');
}

export async function setPermissionProfile(profileId: string): Promise<void> {
  const id = state.activeId;
  if (!id) {
    updateActiveTab({ draft: { ...state.draft, profileId } });
    return;
  }
  if (!(await ensureLive(id))) return;
  const r = await act('session/setPermissionProfile', { commandId: uuidv7(), sessionId: id, profileId });
  if (r.ok) patchView(id, () => ({ permissionProfileId: profileId }));
  else fail(r, 'Không đổi được quyền');
}

export async function setApprovalMode(mode: string): Promise<void> {
  const id = state.activeId;
  if (!id || !(await ensureLive(id))) return;
  const r = await act('session/setApprovalMode', { commandId: uuidv7(), sessionId: id, mode });
  if (r.ok) patchView(id, () => ({ approvalMode: mode }));
  else fail(r, 'Không đổi được chế độ phê duyệt');
}

export async function forkSession(sessionId: string, lastTurnId?: string): Promise<void> {
  const r = await act<{ session: Session; history: SessionHistory; viewCursor: string }>('session/fork', {
    commandId: uuidv7(),
    sessionId,
    ...(lastTurnId ? { cutPoint: { lastTurnId } } : {}),
  });
  if (!r.ok) return fail(r, 'Không rẽ nhánh được');
  const s = r.result.session;
  const folded = await foldHistory(s.sessionId, r.result.history, r.result.viewCursor);
  setState((st) => ({ views: { ...st.views, [s.sessionId]: { ...emptyView(s.sessionId, 'live'), ...sessionFacts(s), ...folded, loading: false } } }));
  upsertSessionRow(s);
  openTabFor(s.sessionId, s.workspaceRoot || state.project);
  toast('Đã tạo nhánh mới trong tab mới.', 'ok');
}

export async function sideChat(sessionId: string): Promise<void> {
  if (!(await ensureLive(sessionId))) return;
  const r = await act<{ session: Session; history: SessionHistory; viewCursor: string }>('session/sideChat', { commandId: uuidv7(), sessionId });
  if (!r.ok) return fail(r, 'Không mở được side chat');
  const s = r.result.session;
  setState((st) => ({ views: { ...st.views, [s.sessionId]: { ...emptyView(s.sessionId, 'live'), ...sessionFacts(s), loading: false, viewCursor: r.result.viewCursor } } }));
  upsertSessionRow(s);
  openTabFor(s.sessionId, s.workspaceRoot || state.project);
}

export async function renameSession(sessionId: string, name: string): Promise<boolean> {
  if (!(await ensureLive(sessionId))) return false;
  const r = await act<{ name?: string }>('session/rename', { commandId: uuidv7(), sessionId, name });
  if (!r.ok) {
    fail(r, 'Không đổi tên được');
    return false;
  }
  patchSessionRow(sessionId, { name: r.result.name || name });
  return true;
}

export async function compact(): Promise<void> {
  const id = state.activeId;
  if (!id || !(await ensureLive(id))) return;
  const r = await act<{ status: string; reason?: string }>('session/compact', { commandId: uuidv7(), sessionId: id });
  if (!r.ok) return fail(r, 'Không nén được');
  toast(r.result.status === 'noop' ? `Không có gì để nén (${r.result.reason || 'noop'}).` : 'Đang nén ngữ cảnh…');
}

export async function requestRecap(): Promise<void> {
  const id = state.activeId;
  if (!id || !(await ensureLive(id))) return;
  const commandId = uuidv7();
  const r = await act('recap/request', { commandId, sessionId: id });
  if (!r.ok) return fail(r, 'Không tạo được recap');
  setState({ modal: { kind: 'recap', sessionId: id, commandId } });
}

export async function stopAllTasks(): Promise<void> {
  const id = state.activeId;
  if (!id || !(await ensureLive(id))) return;
  fail(await act('task/stopAll', { commandId: uuidv7(), sessionId: id }), 'Không dừng được tác vụ nền');
}

export async function goalCommand(verb: 'set' | 'edit' | 'clear' | 'pause' | 'resume', objective?: string): Promise<void> {
  const id = state.activeId ?? (await startNewSession());
  if (!id || !(await ensureLive(id))) return;
  const params: Record<string, unknown> = { commandId: uuidv7(), sessionId: id };
  if (verb === 'set' || verb === 'edit') params.objective = objective || '';
  fail(await act(`goal/${verb}`, params), 'Lệnh goal thất bại');
}

/** Returns true when the host accepted the decision. */
export async function decideApproval(a: ApprovalRequestParams, choiceId: string, feedback?: string): Promise<boolean> {
  const r = await act('approval/decide', {
    commandId: uuidv7(),
    sessionId: a.sessionId,
    approvalId: a.approvalId,
    choiceId,
    requirementId: a.currentRequirementId,
    ...(feedback ? { feedback } : {}),
  });
  if (r.ok) {
    // terminal=true: this decision closed the approval; drop the card now instead of waiting for approval/resolved.
    if ((r.result as ApprovalDecideResult | undefined)?.terminal) markApprovalSettled(a.sessionId, a.approvalId);
    return true;
  }
  const kind = r.error.data?.kind;
  if (kind === 'approvalAlreadyResolved' || kind === 'approvalNotFound') {
    // Someone (an earlier click, the auto-reviewer, policy) already settled it; the card is stale.
    markApprovalSettled(a.sessionId, a.approvalId);
    const res = r.error.data?.resolution as { decision?: string; resolvedBy?: string } | undefined;
    toast(res ? `Yêu cầu này đã được xử lý (${res.decision}${res.resolvedBy ? `, bởi ${res.resolvedBy}` : ''}).` : 'Yêu cầu này đã được xử lý.', 'info');
    return false;
  }
  fail(r, 'Không gửi được quyết định');
  return false;
}

export async function answerInput(u: UserInputRequestParams, answers: Array<{ questionId: string; selectedLabel?: string; selectedLabels?: string[]; freeText?: string; note?: string }>): Promise<void> {
  const r = await act('userInput/answer', { commandId: uuidv7(), sessionId: u.sessionId, userInputId: u.userInputId, answers });
  if (r.ok) return;
  const kind = r.error.data?.kind;
  if (kind === 'userInputAlreadySettled' || kind === 'userInputNotFound') {
    markInputSettled(u.sessionId, u.userInputId);
    toast('Câu hỏi này đã được xử lý.', 'info');
    return;
  }
  fail(r, 'Không gửi được câu trả lời');
}

export async function clarifyInput(u: UserInputRequestParams, content: string): Promise<void> {
  fail(await act('userInput/clarify', { commandId: uuidv7(), sessionId: u.sessionId, userInputId: u.userInputId, clarification: { format: 'text', content } }), 'Không gửi được');
}

export async function cancelInput(u: UserInputRequestParams): Promise<void> {
  fail(await act('userInput/cancel', { commandId: uuidv7(), sessionId: u.sessionId, userInputId: u.userInputId }), 'Không huỷ được');
}

export async function exportSession(sessionId: string, redacted = false): Promise<void> {
  const r = await muse.cli.exportSession({ sessionId, redacted });
  if (r.canceled) return;
  if (r.ok) toast(`Đã xuất: ${r.path}`, 'ok');
  else toast(`Xuất thất bại: ${r.error}`, 'error');
}

/**
 * Hand a session to the real CLI in a terminal. If this desktop host holds the
 * session, the host is restarted first so the terminal can take the lease.
 */
export async function openInTerminal(sessionId?: string | null): Promise<void> {
  const v = sessionId ? state.views[sessionId] : undefined;
  const row = sessionId ? state.sessions.find((s) => s.sessionId === sessionId) : undefined;
  const cwd = row?.workspaceRoot || state.project || undefined;
  const args = sessionId ? ['resume', sessionId] : [];
  const go = async () => {
    const r = await muse.cli.openTerminal({ cwd: cwd ?? undefined, args });
    if (!r.ok) toast(`Không mở được terminal: ${r.error}`, 'error');
  };
  const anyRunning = Object.values(state.views).some((x) => x.mode === 'live' && x.activeTurnId);
  if (v?.mode === 'live') {
    if (anyRunning) {
      toast('Có lượt chat đang chạy. Hãy chờ xong hoặc dừng trước khi chuyển sang terminal.', 'error');
      return;
    }
    confirmAction({
      title: 'Chuyển session sang terminal',
      risk: 'execute',
      body: 'Session này đang được Desktop giữ. Desktop sẽ khởi động lại kết nối tới Muse CLI để giải phóng session (dữ liệu session không bị thay đổi), rồi mở terminal chạy muse resume.',
      details: [`muse ${args.join(' ')}`, ...(cwd ? [`trong ${cwd}`] : [])],
      confirmLabel: 'Giải phóng và mở terminal',
      onConfirm: async () => {
        await muse.host.restart();
        await go();
      },
    });
    return;
  }
  await go();
}

/**
 * `muse serve` on Windows reports `sandboxAvailability: unavailable` (the TUI
 * uses the windows_elevated backend, the stdio host does not), so every shell
 * tool call fails with "sandbox enforcement unavailable". The only host-side
 * remedy is `--disable-sandbox`; the user must opt in explicitly.
 */
export function confirmDisableSandbox(): void {
  const f = state.prefs?.hostFlags;
  if (!f) return;
  changeHostFlags(
    { ...f, disableSandbox: true },
    'Muse CLI ở chế độ serve báo sandbox không khả dụng trên Windows, nên mọi lệnh shell của model đều bị chặn. Các lệnh vẫn đi qua cơ chế phê duyệt như cũ.',
  );
}

/** Opens a confirmation for a risky action (see ConfirmSpec). */
export function confirmAction(spec: ConfirmSpec): void {
  setState({ confirm: spec });
}

const anyTurnRunning = () => Object.values(state.views).some((x) => x.mode === 'live' && x.activeTurnId);

/**
 * Applies new `muse serve` flags and reconnects. A change that widens what
 * Muse may do (sandbox off, trust every project, open sandbox network) is
 * confirmed first; turning the sandbox off also needs the risk box ticked.
 * Narrowing applies directly. Never changes anything while a turn runs.
 */
export function changeHostFlags(next: HostFlags, context?: string): void {
  const p = state.prefs;
  if (!p) return;
  const apply = async () => {
    if (anyTurnRunning()) {
      toast('Có lượt chat đang chạy. Hãy chờ xong hoặc dừng trước khi kết nối lại.', 'error');
      return;
    }
    await updatePrefs({ hostFlags: next });
    setState({ modal: null });
    await muse.host.restart();
  };
  const flagLine = ['muse serve', next.trustWorkspace && '--trust-workspace', next.disableSandbox && '--disable-sandbox', next.sandboxNetwork && `--sandbox-network ${next.sandboxNetwork}`].filter(Boolean).join(' ');
  const wider = widening({ ...p.hostFlags, autoApprove: p.autoApprove }, { ...next, autoApprove: p.autoApprove });
  if (!wider) {
    void apply();
    return;
  }
  confirmAction({
    title: next.disableSandbox && !p.hostFlags.disableSandbox ? 'Tắt sandbox cho muse serve' : 'Mở rộng quyền của muse serve',
    risk: wider.risk,
    danger: true,
    body: `${context ? context + ' ' : ''}Desktop sẽ khởi động lại kết nối tới Muse CLI (session đang mở được đóng có trật tự, dữ liệu không mất). Bạn có thể đổi lại trong Cài đặt ▸ Quyền & Sandbox.`,
    permissions: wider.reasons,
    details: [flagLine],
    acknowledge: wider.acknowledge,
    confirmLabel: next.disableSandbox && !p.hostFlags.disableSandbox ? 'Tắt sandbox và kết nối lại' : 'Áp dụng và kết nối lại',
    onConfirm: apply,
  });
}

export function seedComposer(text: string): void {
  setState({ composerSeed: { text, nonce: Date.now() } });
}

export { act, read };
