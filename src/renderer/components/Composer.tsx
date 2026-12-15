import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReasoningEffort, SkillCatalogEntry } from '../../shared/msp/msp';
import { muse, read } from '../api';
import { EFFORTS, findCommand, SLASH_COMMANDS } from '../commands';
import {
  compact,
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
  sideChat,
  steer,
  stopAllTasks,
  toast,
  useStore,
  type Attachment,
} from '../store';
import { Dropdown } from './Menu';
import { IconCpu, IconImage, IconSend, IconShield, IconSpark, IconStop, IconX } from './Icons';

interface Suggestion {
  key: string;
  label: string;
  desc: string;
  insert: string;
  tag?: string;
}

function confirmModel(title: string, body: string, run: () => void | Promise<void>) {
  setState({ modal: { kind: 'confirm', title, body, confirmLabel: 'Tiếp tục', onConfirm: run } });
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
      setState({ panel: 'usage' });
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
    case 'rules':
    case 'voice':
      toast(`/${cmd.name} chỉ có trong TUI. Đang mở terminal…`);
      await openInTerminal(id);
      return true;
    default:
      toast(`/${cmd.name}: ${cmd.where}`);
      return true;
  }
}

/** Unsent composer content per tab key (in memory only). */
const TAB_DRAFTS = new Map<string, { text: string; atts: Attachment[] }>();

export function Composer() {
  const activeId = useStore((s) => s.activeId);
  const view = useStore((s) => (s.activeId ? s.views[s.activeId] : undefined));
  const models = useStore((s) => s.models);
  const profiles = useStore((s) => s.profiles);
  const draft = useStore((s) => s.draft);
  const seed = useStore((s) => s.composerSeed);
  const project = useStore((s) => s.project);
  const [text, setText] = useState('');
  const [atts, setAtts] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<SkillCatalogEntry[]>([]);
  const [sugIdx, setSugIdx] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const activeTab = useStore((s) => s.activeTab);
  const textRef = useRef(text);
  textRef.current = text;
  const attsRef = useRef(atts);
  attsRef.current = atts;

  const running = !!view?.activeTurnId;
  const live = view?.mode === 'live';

  // Each tab keeps its own unsent text and attachments.
  useEffect(() => {
    const key = activeTab;
    setText(key ? TAB_DRAFTS.get(key)?.text ?? '' : '');
    setAtts(key ? TAB_DRAFTS.get(key)?.atts ?? [] : []);
    if (key) ta.current?.focus();
    return () => {
      if (key) TAB_DRAFTS.set(key, { text: textRef.current, atts: attsRef.current });
    };
  }, [activeTab]);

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

  const addImageFiles = async (files: File[]) => {
    for (const f of files) {
      if (!/^image\/(png|jpe?g|gif|webp)$/.test(f.type)) continue;
      if (f.size > 8 * 1024 * 1024) {
        toast(`${f.name || 'Ảnh'} lớn hơn 8 MB.`, 'error');
        continue;
      }
      const base64 = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).replace(/^data:[^,]*,/, ''));
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(f);
      });
      const ext = f.type.split('/')[1].replace('jpeg', 'jpg');
      setAtts((a) => [...a, { name: f.name && f.name !== 'image.png' ? f.name : `anh-dan-${a.length + 1}.${ext}`, mediaType: f.type, base64 }]);
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.items)
      .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (!files.length) return;
    e.preventDefault();
    void addImageFiles(files);
  };

  const onDrop = (e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    void addImageFiles(files);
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

  const submit = async () => {
    const t = text.trim();
    if ((!t && !atts.length) || busy) return;
    setBusy(true);
    try {
      if (t.startsWith('!') && t.length > 1 && !atts.length) {
        setText('');
        await runUserShell(t.slice(1).trim());
        return;
      }
      if (t.startsWith('/') && !atts.length) {
        const handled = await runSlash(t, skills);
        if (handled) {
          setText('');
          return;
        }
      }
      const ok = await sendPrompt(t, atts);
      if (ok) {
        setText('');
        setAtts([]);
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
    if (e.key === 'Escape' && running) void interrupt();
  };

  const attach = async () => {
    try {
      const img = await muse.dialog.pickImage();
      if (img) setAtts((a) => [...a, img]);
    } catch (err) {
      toast(String((err as Error).message || err), 'error');
    }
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
        {atts.length > 0 && (
          <div className="atts">
            {atts.map((a, i) => (
              <span key={i} className="att">
                <img className="att-thumb" src={`data:${a.mediaType};base64,${a.base64}`} alt="" /> {a.name}
                <button className="icon-btn tiny" aria-label="Bỏ ảnh" onClick={() => setAtts((x) => x.filter((_, k) => k !== i))}>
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
          placeholder={placeholder}
          rows={1}
          aria-label="Soạn tin nhắn"
          disabled={!project && !activeId}
        />
        <div className="composer-bar">
          <button className="icon-btn" title="Đính kèm ảnh (hoặc dán Ctrl+V, kéo thả)" aria-label="Đính kèm ảnh" onClick={() => void attach()}>
            <IconImage />
          </button>
          <Dropdown
            up
            title="Model (session/setModel)"
            trigger={
              <span className="chip">
                <IconCpu size={13} /> {modelRow?.displayLabel || modelId || 'model mặc định'}
              </span>
            }
            items={[
              { header: activeId ? 'Model cho session này' : 'Model cho session mới' },
              ...(models?.models ?? []).map((m) => ({ label: m.displayLabel, hint: m.isDefault ? 'mặc định' : m.releaseDate || undefined, checked: m.modelId === modelId, onClick: () => void setModel(m.modelId) })),
            ]}
          />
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
          <button className="btn primary small" onClick={() => void submit()} disabled={busy || (!text.trim() && !atts.length)} title="Gửi (Enter)">
            <IconSend size={14} /> Gửi
          </button>
        </div>
      </div>
    </div>
  );
}
