import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReasoningEffort, SkillCatalogEntry } from '../../shared/msp/msp';
import type { LibraryAddResult, LibraryItem } from '../../shared/ipc';
import { partFor } from '../../shared/attachments';
import { composeContext, type ContextBlockInput } from '../../shared/context-composer';
import type { MemoryItem } from '../../shared/memory';
import { ragNamespace, type RagHit } from '../../shared/rag';
import { samePath } from '../format';
import { openSession } from '../store';
import { muse, read } from '../api';
import { cancelRecording, startRecording, stopRecording } from '../audio';
import { EFFORTS, findCommand, SLASH_COMMANDS } from '../commands';
import {
  compact,
  confirmAction,
  draftDefaults,
  exportSession,
  forkSession,
  getState,
  goalCommand,
  interrupt,
  newDraft,
  openInTerminal,
  requestRecap,
  runUserShell,
  sendPrompt,
  setEffort,
  setModel,
  setPermissionProfile,
  setState,
  setUsagePopover,
  sideChat,
  steer,
  stopAllTasks,
  toast,
  updatePrefs,
  useStore,
  openLibraryPicker,
  toAttachment,
  loadLibrary,
  loadAnalysis,
  type AttachmentRef,
} from '../store';
import { Dropdown } from './Menu';
import { menuPoint, useChatMenu } from './ChatMenu';
import { UsageRing } from './UsageRing';
import { libraryUrl } from './Library';
import { IconCpu, IconFile, IconFolder, IconMic, IconPaperclip, IconSend, IconShield, IconSpark, IconStop, IconVideo, IconX } from './Icons';

interface Suggestion {
  key: string;
  label: string;
  desc: string;
  insert: string;
  tag?: string;
}

function confirmModel(title: string, body: string, run: () => void | Promise<void>) {
  confirmAction({ title, body, usesModel: true, confirmLabel: 'Tiếp tục', onConfirm: run });
}

/** Desktop handling of TUI slash commands. Returns true when consumed. */
async function runSlash(raw: string, skills: SkillCatalogEntry[]): Promise<boolean> {
  const m = /^\/(\S+)\s*([\s\S]*)$/.exec(raw.trim());
  if (!m) return false;
  const name = m[1];
  const rest = m[2].trim();
  const s = getState();
  const id = s.activeId;

  const skill = skills.find((k) => k.selector === name);
  if (skill) {
    await sendPrompt(rest, [], { skill: { selector: skill.selector, args: rest || undefined }, displayText: raw.trim() });
    return true;
  }
  if (name === 'skill') {
    const [sel, ...args] = rest.split(/\s+/);
    if (!sel) return toast('Cú pháp: /skill <id> [prompt]', 'error'), true;
    await sendPrompt(args.join(' '), [], { skill: { selector: sel, args: args.join(' ') || undefined }, displayText: raw.trim() });
    return true;
  }

  const cmd = findCommand(name);
  if (!cmd) return false;
  switch (cmd.name) {
    case 'new':
      newDraft();
      return true;
    case 'resume':
      toast('Bấm session cần tiếp tục trong sidebar; nó sẽ mở thành một tab.');
      return true;
    case 'fork':
      if (!id) return toast('Chưa có session để rẽ nhánh.', 'error'), true;
      await forkSession(id);
      if (rest) await sendPrompt(rest, []);
      return true;
    case 'rewind':
      toast('Di chuột lên một tin nhắn của bạn và bấm "Rẽ nhánh & sửa".');
      return true;
    case 'side':
      if (!id) return toast('Chưa có session.', 'error'), true;
      await sideChat(id);
      if (rest) await sendPrompt(rest, []);
      return true;
    case 'name':
      if (!id) return toast('Chưa có session.', 'error'), true;
      setState({ modal: { kind: 'rename', sessionId: id, current: rest } });
      return true;
    case 'model':
      if (rest) await setModel(rest);
      else toast('Chọn model bằng nút model ở dưới khung soạn.');
      return true;
    case 'effort':
      if (rest && (EFFORTS as readonly string[]).includes(rest)) await setEffort(rest as ReasoningEffort);
      else toast(`Cú pháp: /effort ${EFFORTS.join('|')}`);
      return true;
    case 'settings':
      setState({ modal: { kind: 'settings', tab: 'cli' } });
      return true;
    case 'theme':
      setState({ modal: { kind: 'settings', tab: 'appearance' } });
      return true;
    case 'compact':
      confirmModel('Nén ngữ cảnh', 'Muse CLI sẽ dùng model để tóm tắt hội thoại (/compact). Thao tác này có tính vào mức sử dụng.', () => compact());
      return true;
    case 'export':
      if (!id) return toast('Chưa có session để xuất.', 'error'), true;
      await exportSession(id);
      return true;
    case 'copy': {
      const v = id ? s.views[id] : undefined;
      const last = v ? [...v.order].reverse().map((k) => v.items[k]).find((it) => it?.kind === 'agentMessage' && it.text) : undefined;
      if (last?.text) {
        await muse.shell.copy(last.text);
        toast('Đã copy phản hồi gần nhất.', 'ok');
      } else toast('Chưa có phản hồi để copy.');
      return true;
    }
    case 'recap':
      confirmModel('Tạo recap', 'Muse CLI sẽ gọi model để tóm tắt hoạt động gần đây (/recap). Thao tác này có tính vào mức sử dụng.', () => requestRecap());
      return true;
    case 'skills':
      setState({ modal: { kind: 'settings', tab: 'skills' } });
      return true;
    case 'plugins':
      setState({ modal: { kind: 'settings', tab: 'plugins' } });
      return true;
    case 'mcp':
      setState({ modal: { kind: 'settings', tab: 'mcp' } });
      return true;
    case 'goal': {
      const [verb, ...obj] = rest.split(/\s+/);
      if (!rest) return toast('Cú pháp: /goal <mục tiêu> | edit <mục tiêu> | clear | pause | resume'), true;
      if (verb === 'clear' || verb === 'cancel' || verb === 'stop') await goalCommand('clear');
      else if (verb === 'pause') await goalCommand('pause');
      else if (verb === 'resume') await goalCommand('resume');
      else if (verb === 'edit') await goalCommand('edit', obj.join(' '));
      else await goalCommand('set', rest);
      return true;
    }
    case 'feedback':
      setState({ modal: { kind: 'feedback', classification: 'other' } });
      return true;
    case 'bug':
      setState({ modal: { kind: 'feedback', classification: 'bug' } });
      return true;
    case 'stop':
      await stopAllTasks();
      return true;
    case 'status':
    case 'subagents':
    case 'workflows':
    case 'questions':
      setState({ panel: 'status' });
      return true;
    case 'usage':
    case 'upgrade':
      setUsagePopover(true);
      return true;
    case 'tasks':
      setState({ panel: 'tasks' });
      return true;
    case 'permissions':
      toast('Chọn quyền bằng nút khiên ở dưới khung soạn.');
      return true;
    case 'login':
    case 'logout':
      setState({ modal: { kind: 'settings', tab: 'account' } });
      return true;
    case 'help':
      setState({ modal: { kind: 'help' } });
      return true;
    case 'init':
    case 'deep-research':
      // TUI built-ins that run as a prompt; forwarded verbatim like the TUI records them.
      await sendPrompt(raw.trim(), []);
      return true;
    case 'voice':
      toast('Bấm nút micro ở khung soạn để nói thay vì gõ.');
      return true;
    case 'rules':
      toast(`/${cmd.name} chỉ có trong TUI. Đang mở terminal…`);
      await openInTerminal(id);
      return true;
    default:
      toast(`/${cmd.name}: ${cmd.where}`);
      return true;
  }
}

interface TabDraft {
  text: string;
  /** Library items attached by reference (LIB-02). */
  atts: AttachmentRef[];
  /** `@` mentions from File Explorer (folders end with `/`). */
  mentions: string[];
  /** The text came from voice input. */
  fromVoice: boolean;
}

/** Unsent composer content per tab key (in memory only). */
const TAB_DRAFTS = new Map<string, TabDraft>();
const NO_MENTIONS: string[] = [];
const NO_ATTS: AttachmentRef[] = [];
/** Last File Explorer hand-off applied (so a remount does not re-add removed chips). */
let consumedMentions = 0;
/** Last Library picker hand-off applied. */
let consumedAttach = 0;

const ipcError = (e: unknown) => String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function micError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Muse Desktop không được phép dùng micro. Kiểm tra Windows Settings ▸ Privacy & security ▸ Microphone.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Không tìm thấy micro trên máy.';
  if (name === 'NotReadableError') return 'Micro đang được ứng dụng khác dùng.';
  return `Không ghi âm được: ${(e as Error)?.message || e}`;
}

export function Composer() {
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const models = useStore((s) => s.models);
  const profiles = useStore((s) => s.profiles);
  const draft = useStore((s) => s.draft);
  const seed = useStore((s) => s.composerSeed);
  const project = useStore((s) => s.project);
  const mentionSeed = useStore((s) => s.composerMentions);
  const attachSeed = useStore((s) => s.composerAttach);
  const autoModel = useStore((s) => s.prefs?.autoModel);
  const analyses = useStore((s) => s.analyses);
  const [text, setText] = useState('');
  const [atts, setAtts] = useState<AttachmentRef[]>(NO_ATTS);
  // Chips offer "Kèm phân tích" only for a file with a current analysis that still matches its content (LIB-03).
  useEffect(() => {
    for (const a of atts) if (!getState().analyses[a.attachmentId]) void loadAnalysis(a.attachmentId);
  }, [atts]);
  const hasCurrentAnalysis = (id: string) => {
    const cur = analyses[id]?.current;
    return !!cur?.content && !cur.stale;
  };
  const [mentions, setMentions] = useState<string[]>(NO_MENTIONS);
  const [fromVoice, setFromVoice] = useState(false);
  const [includeContext, setIncludeContext] = useState(true);
  const [previewContext, setPreviewContext] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [ragHits, setRagHits] = useState<RagHit[]>([]);
  const [rec, setRec] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [recStart, setRecStart] = useState(0);
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<SkillCatalogEntry[]>([]);
  const [sugIdx, setSugIdx] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const menu = useChatMenu();
  const activeTab = useStore((s) => s.activeTab);
  const draftRef = useRef<TabDraft>({ text, atts, mentions, fromVoice });
  draftRef.current = { text, atts, mentions, fromVoice };

  const running = !!view?.activeTurnId;
  const live = view?.mode === 'live';

  // Each tab keeps its own unsent text, attachments and mentions.
  useEffect(() => {
    const key = activeTab;
    const d = key ? TAB_DRAFTS.get(key) : undefined;
    setText(d?.text ?? '');
    setAtts(d?.atts ?? NO_ATTS);
    setMentions(d?.mentions ?? NO_MENTIONS);
    setFromVoice(d?.fromVoice ?? false);
    if (key) ta.current?.focus();
    return () => {
      if (key) TAB_DRAFTS.set(key, draftRef.current);
    };
  }, [activeTab]);

  // File Explorer "Tag vào chat" hands paths to this tab's composer.
  useEffect(() => {
    if (!mentionSeed || mentionSeed.nonce === consumedMentions || mentionSeed.tabKey !== activeTab) return;
    consumedMentions = mentionSeed.nonce;
    setMentions((m) => [...m, ...mentionSeed.paths.filter((p) => !m.includes(p))]);
    ta.current?.focus();
  }, [mentionSeed, activeTab]);

  // "Từ Thư viện…" hands Library items to this tab's composer.
  useEffect(() => {
    if (!attachSeed || attachSeed.nonce === consumedAttach || attachSeed.tabKey !== activeTab) return;
    consumedAttach = attachSeed.nonce;
    setAtts((a) => [...a, ...attachSeed.items.filter((x) => !a.some((k) => k.attachmentId === x.attachmentId))]);
    ta.current?.focus();
  }, [attachSeed, activeTab]);

  // Recording timer; leaving the composer drops an unfinished recording.
  useEffect(() => {
    if (rec !== 'recording') return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => cancelRecording(), []);

  const insertAtCursor = (said: string) => {
    const el = ta.current;
    const cur = draftRef.current.text;
    const start = el ? el.selectionStart : cur.length;
    const end = el ? el.selectionEnd : cur.length;
    const before = cur.slice(0, start);
    const after = cur.slice(end);
    const pad = before && !/\s$/.test(before) ? ' ' : '';
    setText(before + pad + said + (after && !/^\s/.test(after) ? ' ' : '') + after);
    requestAnimationFrame(() => {
      const pos = (before + pad + said).length;
      ta.current?.focus();
      ta.current?.setSelectionRange(pos, pos);
    });
  };

  const toggleMic = async () => {
    if (rec === 'transcribing') return;
    if (rec === 'idle') {
      try {
        await startRecording();
        setRecStart(Date.now());
        setRec('recording');
      } catch (e) {
        toast(micError(e), 'error');
      }
      return;
    }
    // Stop: the only place that runs `muse voice transcribe` (model usage).
    setRec('transcribing');
    try {
      const wav = await stopRecording();
      const r = await muse.voice.transcribe(wav);
      if (!r.ok) toast(`Không chuyển được giọng nói thành chữ: ${r.error}`, 'error');
      else if (!r.text) toast('Không nhận ra lời nói nào trong đoạn ghi âm.');
      else {
        insertAtCursor(r.text);
        setFromVoice(true);
      }
    } catch (e) {
      toast(`Không xử lý được đoạn ghi âm: ${(e as Error)?.message || e}`, 'error');
    } finally {
      setRec('idle');
    }
  };

  const cancelMic = () => {
    cancelRecording();
    setRec('idle');
    toast('Đã huỷ ghi âm.');
  };

  useEffect(() => {
    if (seed) {
      setText(seed.text);
      ta.current?.focus();
    }
  }, [seed]);

  // Loaded session: the host's exact set (skill/list). Otherwise the CLI's
  // own list for this project (global + project skills), no session needed.
  useEffect(() => {
    let gone = false;
    if (activeId && live) {
      void read<{ skills: SkillCatalogEntry[] }>('skill/list', { sessionId: activeId }).then((r) => !gone && setSkills(r.ok ? r.result.skills : []));
    } else {
      void muse.admin.skillsList(project || undefined).then((r) => {
        if (gone || !r.ok) return;
        setSkills(
          r.skills
            .filter((k) => k.activation !== 'off')
            .map((k) => ({ selector: k.selector, displayName: k.displayName, description: k.description, source: k.scope as SkillCatalogEntry['source'] })),
        );
      });
    }
    return () => {
      gone = true;
    };
  }, [activeId, live, project]);

  // Every attachment is a Library item first (LIB-02); a file the CLI cannot take stays in the Library with the reason.
  const attachItems = (items: LibraryItem[]) => {
    const ok: AttachmentRef[] = [];
    for (const it of items) {
      const p = partFor(it);
      if (p.ok) ok.push(toAttachment(it));
      else toast(`${it.name} đã ở Thư viện nhưng không đính kèm được: ${p.reason}`, 'error');
    }
    if (ok.length) setAtts((a) => [...a, ...ok.filter((x) => !a.some((k) => k.attachmentId === x.attachmentId))]);
    void loadLibrary();
  };
  const reportAdd = (r: LibraryAddResult) => {
    if (r.errors.length) toast(`Không thêm được: ${r.errors.slice(0, 3).join(' ')}`, 'error');
    attachItems(r.items);
  };

  const pastedName = (ext: string) => `anh-dan-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
  const addImageBytes = async (name: string, mime: string, base64: string) => {
    try {
      const r = await muse.library.addBytes(name, mime, base64);
      if (r.ok) attachItems([r.item]);
      else toast(`Không thêm được ảnh dán: ${r.error}`, 'error');
    } catch (e) {
      toast(`Không thêm được ảnh dán: ${ipcError(e)}`, 'error');
    }
  };

  const addPastedImages = async (files: File[]) => {
    for (const f of files) {
      const base64 = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).replace(/^data:[^,]*,/, ''));
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(f);
      });
      const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
      await addImageBytes(f.name && f.name !== 'image.png' ? f.name : pastedName(ext), f.type, base64);
    }
  };

  // "Dán ảnh" of the context menu: main reads the clipboard image; it goes into the Library like Ctrl+V.
  const pasteClipboardImage = async () => {
    try {
      const r = await muse.clipboard.readImage();
      if (!r.ok) toast(r.error, 'error');
      else await addImageBytes(pastedName(r.mime.split('/')[1].replace('jpeg', 'jpg')), r.mime, r.base64);
    } catch (e) {
      toast(`Không dán được ảnh: ${ipcError(e)}`, 'error');
    }
    ta.current?.focus();
  };

  /**
   * CHAT-01: right-click (or Shift+F10) in the text box. Edits go back through
   * the text box with its selection restored (`execCommand`), so Ctrl+Z undoes them.
   */
  const onComposerMenu = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = el;
    const { x, y } = menuPoint(e);
    void muse.clipboard
      .state()
      .catch(() => ({ hasText: false, hasImage: false }))
      .then((clip) => {
        const picked = el.value.slice(start, end);
        const edit = (fn: () => void) => {
          el.focus();
          el.setSelectionRange(start, end);
          fn();
        };
        menu.openAt(x, y, 'Menu khung soạn', [
          {
            label: 'Cắt',
            hint: 'Ctrl+X',
            disabled: !picked,
            onClick: () =>
              edit(() => {
                void muse.shell.copy(picked);
                document.execCommand('delete');
              }),
          },
          { label: 'Sao chép', hint: 'Ctrl+C', disabled: !picked, onClick: () => edit(() => void muse.shell.copy(picked)) },
          {
            label: 'Dán',
            hint: 'Ctrl+V',
            disabled: !clip.hasText,
            title: clip.hasText ? undefined : 'Clipboard không có chữ',
            onClick: () => void muse.clipboard.readText().then((t) => t && edit(() => document.execCommand('insertText', false, t))),
          },
          { label: 'Dán ảnh', hint: 'vào Thư viện', disabled: !clip.hasImage, title: clip.hasImage ? undefined : 'Clipboard không có ảnh', onClick: () => void pasteClipboardImage() },
          'sep',
          {
            label: 'Chọn tất cả',
            hint: 'Ctrl+A',
            disabled: !el.value,
            onClick: () => {
              el.focus();
              el.select();
            },
          },
        ]);
      });
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.items)
      .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (!files.length) return;
    e.preventDefault();
    void addPastedImages(files);
  };

  const onDrop = (e: React.DragEvent) => {
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => muse.fs.pathForFile(f))
      .filter((p): p is string => !!p);
    if (!paths.length) return;
    e.preventDefault();
    void muse.library
      .addPaths(paths)
      .then(reportAdd)
      .catch((err) => toast(`Không thêm được file: ${ipcError(err)}`, 'error'));
  };

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(260, el.scrollHeight) + 'px';
  }, [text]);

  const suggestions: Suggestion[] = useMemo(() => {
    const m = /^\/(\S*)$/.exec(text);
    if (!m) return [];
    const q = m[1].toLowerCase();
    const cmds: Suggestion[] = SLASH_COMMANDS.filter((c) => c.coverage !== 'na')
      .filter((c) => c.name.startsWith(q) || c.aliases?.some((a) => a.startsWith(q)))
      .map((c) => ({ key: 'c:' + c.name, label: '/' + c.name + (c.args ? ' ' + c.args : ''), desc: c.desc, insert: '/' + c.name + ' ', tag: c.usesModel ? 'dùng model' : c.coverage === 'terminal' ? 'terminal' : undefined }));
    const sk: Suggestion[] = skills
      .filter((k) => k.selector.toLowerCase().startsWith(q))
      .map((k) => ({ key: 's:' + k.selector, label: '/' + k.selector + (k.argumentHint ? ' ' + k.argumentHint : ''), desc: k.description, insert: '/' + k.selector + ' ', tag: 'skill' }));
    return [...sk, ...cmds].slice(0, 12);
  }, [text, skills]);

  useEffect(() => setSugIdx(0), [suggestions.length]);

  useEffect(() => {
    setIncludeContext(true);
    setPreviewContext(false);
  }, [activeId]);

  const generalDir = useStore((s) => s.generalDir);
  const popup = useStore((s) => s.popup);
  const isFirstTurn = !activeId || (!!view && view.order.length === 0);
  const personalization = useStore((s) => s.prefs?.personalization);

  useEffect(() => {
    if (!isFirstTurn || popup === 'memory') return;
    const isGeneral = !project || samePath(project, generalDir);
    let gone = false;
    void muse.memory
      .select({ scope: isGeneral ? 'general' : 'project', projectPath: isGeneral ? null : project, budgetTokens: 600 })
      .then((rows) => {
        if (!gone) setMemories(rows);
      });
    return () => {
      gone = true;
    };
  }, [isFirstTurn, project, generalDir, popup]);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 4 || q.startsWith('/') || q.startsWith('!')) {
      setRagHits([]);
      return;
    }
    let gone = false;
    const t = setTimeout(() => {
      const ns = ragNamespace(project, generalDir);
      void muse.rag.search({ namespace: ns, query: q, topK: 3, budgetTokens: 450, excludeSessionId: activeId }).then((hits) => {
        if (!gone) setRagHits(hits);
      });
    }, 250);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [text, project, generalDir, activeId]);

  const composed = useMemo(() => {
    const blocks: ContextBlockInput[] = [];
    if (isFirstTurn) {
      if (personalization?.enabled && personalization.instructions.trim()) {
        blocks.push({ kind: 'profile', label: 'Cá nhân hoá', text: personalization.instructions, priority: 100 });
      }
      for (const m of memories) {
        blocks.push({ kind: 'memory', label: `Memory: ${m.title}`, text: m.content, priority: m.pinned ? 80 : 60 });
      }
    }
    for (const h of ragHits) {
      blocks.push({ kind: 'rag', label: `Hội thoại trước (${h.sessionTitle})`, text: h.snippet, priority: 40 });
    }
    if (!blocks.length) return null;
    return composeContext(blocks, personalization?.tokenBudget ?? 1200);
  }, [isFirstTurn, personalization, memories, ragHits]);

  const contextSummaryLabel = useMemo(() => {
    if (!composed?.included.length) return 'Cá nhân hoá';
    const kinds: string[] = [];
    if (composed.included.some((x) => x.kind === 'profile')) kinds.push('Cá nhân hoá');
    if (composed.included.some((x) => x.kind === 'memory')) kinds.push('Memory');
    if (composed.included.some((x) => x.kind === 'rag')) kinds.push('RAG');
    return kinds.join(', ');
  }, [composed]);

  const hasContextChip = !!composed?.block;
  const hasExtras = atts.length > 0 || mentions.length > 0 || hasContextChip;

  const submit = async () => {
    const t = text.trim();
    if ((!t && !hasExtras) || busy || rec !== 'idle') return;
    setBusy(true);
    try {
      if (t.startsWith('!') && t.length > 1 && !hasExtras) {
        setText('');
        await runUserShell(t.slice(1).trim());
        return;
      }
      if (t.startsWith('/') && !hasExtras) {
        const handled = await runSlash(t, skills);
        if (handled) {
          setText('');
          return;
        }
      }
      const ok = await sendPrompt(t, atts, {
        mentions,
        fromVoice,
        contextBlock: hasContextChip && includeContext && composed ? composed.block : undefined,
      });
      if (ok) {
        setText('');
        setAtts(NO_ATTS);
        setMentions(NO_MENTIONS);
        setFromVoice(false);
      }
    } finally {
      setBusy(false);
      ta.current?.focus();
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSugIdx((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSugIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setText(suggestions[sugIdx].insert);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (suggestions.length && /^\/\S*$/.test(text) && suggestions[sugIdx].insert.trim() !== text.trim()) {
        setText(suggestions[sugIdx].insert);
        return;
      }
      void submit();
    }
    if (e.key === 'Escape' && rec === 'recording') {
      e.preventDefault();
      cancelMic();
      return;
    }
    if (e.key === 'Escape' && running) void interrupt();
  };

  const attach = async () => {
    try {
      const r = await muse.dialog.pickAttachment();
      if (!r.canceled) reportAdd(r);
    } catch (err) {
      toast(ipcError(err), 'error');
    }
  };

  const toggleAuto = (enabled: boolean) => {
    if (autoModel) void updatePrefs({ autoModel: { ...autoModel, enabled } });
  };

  const defaults = draftDefaults();
  const modelId = activeId ? view?.modelId : draft.modelId ?? defaults.modelId;
  const modelRow = models?.models.find((m) => m.modelId === modelId);
  const effort = activeId ? view?.effort : draft.effort ?? defaults.effort;
  const profileId = activeId ? view?.permissionProfileId : draft.profileId;
  const profile = profiles.find((p) => p.profileId === profileId);
  // `variants` is an array, or an "unknown capability" object on some catalogs.
  const variants: ReasoningEffort[] = Array.isArray(modelRow?.variants) ? (modelRow!.variants as ReasoningEffort[]) : [...EFFORTS];

  const placeholder = !project && !activeId ? 'Chọn thư mục dự án trước…' : running ? 'Muse đang chạy — tin nhắn mới sẽ được xếp hàng (Esc để dừng)' : 'Yêu cầu Muse… ( / lệnh & skills · ! chạy shell · Shift+Enter xuống dòng)';

  return (
    <div className="composer-wrap">
      {menu.node}
      {suggestions.length > 0 && (
        <div className="suggest" role="listbox">
          {suggestions.map((s, i) => (
            <button key={s.key} role="option" aria-selected={i === sugIdx} className={`suggest-row ${i === sugIdx ? 'on' : ''}`} onMouseEnter={() => setSugIdx(i)} onClick={() => { setText(s.insert); ta.current?.focus(); }}>
              <span className="suggest-label">{s.label}</span>
              <span className="suggest-desc ellipsis">{s.desc}</span>
              {s.tag && <span className="pill">{s.tag}</span>}
            </button>
          ))}
        </div>
      )}
      <div className={`composer ${running ? 'running' : ''}`} onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={onDrop}>
        {hasExtras && (
          <div className="atts">
            {hasContextChip && composed && (
              <span className={`att ctx-chip ${includeContext ? '' : 'off'}`}>
                <button
                  type="button"
                  className="btn tiny ghost"
                  aria-pressed={includeContext}
                  onClick={() => setIncludeContext((v) => !v)}
                  title={includeContext ? 'Bấm để bỏ qua ngữ cảnh cá nhân hoá ở lượt này' : 'Bấm để bật lại ngữ cảnh cá nhân hoá'}
                >
                  Ngữ cảnh: {contextSummaryLabel} (~{composed.totalTokens} token){includeContext ? '' : ' · tắt'}
                </button>
                <button
                  type="button"
                  className="btn tiny ghost"
                  aria-expanded={previewContext}
                  onClick={() => setPreviewContext((v) => !v)}
                >
                  {previewContext ? 'Ẩn' : 'Xem'}
                </button>
              </span>
            )}
            {mentions.map((m) => (
              <span key={'m:' + m} className="att mention" title={`Gửi dưới dạng @${m}`}>
                {m.endsWith('/') ? <IconFolder size={14} /> : <IconFile size={14} />}
                <span className="att-name">@{m}</span>
                <button className="icon-btn tiny" aria-label={`Bỏ ${m}`} onClick={() => setMentions((x) => x.filter((k) => k !== m))}>
                  <IconX size={12} />
                </button>
              </span>
            ))}
            {atts.map((a) => (
              <span
                key={'a:' + a.attachmentId}
                className={`att ${a.kind === 'video' ? 'video' : ''}`}
                data-attachment={a.attachmentId}
                title={a.kind === 'video' ? 'Từ Thư viện; gửi lên Muse CLI bằng media/upload khi bấm Gửi' : 'Từ Thư viện; gửi kèm lượt chat khi bấm Gửi'}
              >
                {a.kind === 'image' ? <img className="att-thumb" src={libraryUrl(a.attachmentId)} alt="" /> : <IconVideo size={14} />}
                <span className="att-name">{a.name}</span>
                {a.kind === 'video' && <span className="muted">{sizeText(a.size)}</span>}
                {hasCurrentAnalysis(a.attachmentId) && (
                  <button
                    type="button"
                    className={`att-analysis ${a.withAnalysis ? 'on' : ''}`}
                    aria-pressed={!!a.withAnalysis}
                    aria-label={`Kèm phân tích: ${a.name}`}
                    title={a.withAnalysis ? 'Bản phân tích hiện hành được thêm vào tin nhắn' : 'Thêm bản phân tích hiện hành của file vào tin nhắn'}
                    onClick={() => setAtts((x) => x.map((k) => (k.attachmentId === a.attachmentId ? { ...k, withAnalysis: !k.withAnalysis } : k)))}
                  >
                    <IconSpark size={12} /> Kèm phân tích
                  </button>
                )}
                <button className="icon-btn tiny" aria-label={`Bỏ ${a.name}`} onClick={() => setAtts((x) => x.filter((k) => k.attachmentId !== a.attachmentId))}>
                  <IconX size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          ref={ta}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
          onContextMenu={onComposerMenu}
          placeholder={placeholder}
          rows={1}
          aria-label="Soạn tin nhắn"
          disabled={!project && !activeId}
        />
        <div className="composer-bar">
          <Dropdown
            up
            iconOnly
            className="attach-menu"
            title="Đính kèm"
            trigger={<IconPaperclip />}
            items={[
              { header: 'Ảnh hoặc video (dán Ctrl+V, kéo thả cũng được)' },
              { label: 'Từ máy tính…', hint: 'lưu vào Thư viện', onClick: () => void attach() },
              { label: 'Từ Thư viện…', hint: 'không tải lại file', onClick: () => openLibraryPicker(activeTab) },
            ]}
          />
          <button
            className={`icon-btn mic ${rec !== 'idle' ? 'on' : ''}`}
            title={rec === 'recording' ? 'Dừng và chuyển thành chữ (Esc để huỷ)' : rec === 'transcribing' ? 'Đang chuyển giọng nói thành chữ…' : 'Nói thay vì gõ (muse voice transcribe, có tính vào mức sử dụng)'}
            aria-label={rec === 'recording' ? 'Dừng ghi âm và chuyển thành chữ' : 'Ghi âm giọng nói'}
            aria-pressed={rec === 'recording'}
            disabled={rec === 'transcribing' || (!project && !activeId)}
            onClick={() => void toggleMic()}
          >
            {rec === 'recording' ? <IconStop size={15} /> : <IconMic />}
          </button>
          {rec === 'recording' && (
            <span className="rec-indicator" role="status">
              <span className="rec-dot" aria-hidden="true" /> Đang ghi {clock(Date.now() - recStart)}
            </span>
          )}
          {rec === 'transcribing' && (
            <span className="rec-indicator busy" role="status">
              <span className="pill-spin" aria-hidden="true" /> Đang chuyển giọng nói thành chữ…
            </span>
          )}
          <Dropdown
            up
            title="Model (session/setModel)"
            trigger={
              autoModel?.enabled ? (
                <span className="chip auto">
                  <IconCpu size={13} /> Tự động
                </span>
              ) : (
                <span className="chip">
                  <IconCpu size={13} /> {modelRow?.displayLabel || modelId || 'model mặc định'}
                </span>
              )
            }
            items={[
              { header: activeId ? 'Model cho session này' : 'Model cho session mới' },
              { label: 'Tự động (chọn theo yêu cầu)', hint: 'theo Cài đặt ▸ Model', checked: !!autoModel?.enabled, onClick: () => toggleAuto(!autoModel?.enabled) },
              'sep' as const,
              ...(models?.models ?? []).map((m) => ({
                label: m.displayLabel,
                hint: m.isDefault ? 'mặc định' : m.releaseDate || undefined,
                checked: !autoModel?.enabled && m.modelId === modelId,
                onClick: () => {
                  // Picking a model by hand leaves auto mode.
                  if (autoModel?.enabled) toggleAuto(false);
                  void setModel(m.modelId);
                },
              })),
            ]}
          />
          {autoModel?.enabled ? (
            <span className="chip" title="Chế độ Tự động chọn mức suy luận cho từng lượt">
              <IconSpark size={13} /> effort tự động
            </span>
          ) : (
            <Dropdown
              up
              title="Mức suy luận (session/setReasoningEffort)"
              trigger={
                <span className="chip">
                  <IconSpark size={13} /> {effort || 'effort mặc định'}
                </span>
              }
              items={[{ header: 'Mức suy luận' }, ...variants.map((e) => ({ label: e, checked: e === effort, onClick: () => void setEffort(e) }))]}
            />
          )}
          <Dropdown
            up
            title="Quyền (permission profile)"
            trigger={
              <span className="chip">
                <IconShield size={13} /> {profile?.label || profileId || 'quyền mặc định'}
              </span>
            }
            items={[
              { header: 'Muse Code được phép làm gì' },
              ...profiles.map((p) => ({ label: p.label, hint: p.available ? p.description : 'không khả dụng', disabled: !p.available, checked: p.profileId === profileId, onClick: () => void setPermissionProfile(p.profileId) })),
            ]}
          />
          <div className="grow" />
          <UsageRing />
          {running && text.trim() && (
            <button className="btn small ghost" title="Chèn vào lượt đang chạy (turn/steer)" onClick={() => { const t = text.trim(); setText(''); void steer(t); }}>
              Chèn ngay
            </button>
          )}
          {running ? (
            <button className="btn danger small" onClick={() => void interrupt()} title="Dừng lượt đang chạy (Esc)">
              <IconStop size={14} /> Dừng
            </button>
          ) : null}
          <button className="btn primary small" onClick={() => void submit()} disabled={busy || rec !== 'idle' || (!text.trim() && !hasExtras)} title="Gửi (Enter)">
            <IconSend size={14} /> Gửi
          </button>
        </div>
      </div>
      {previewContext && composed?.block && (
        <div className="ctx-preview" aria-label="Xem trước ngữ cảnh">
          <pre>{composed.block}</pre>
          {ragHits.length > 0 && (
            <div className="ctx-sources">
              <span className="small muted">Nguồn RAG:</span>
              {ragHits.map((h) => (
                <button key={h.chunkId} type="button" className="link-btn small" onClick={() => void openSession(h.sessionId)}>
                  {h.sessionTitle}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
