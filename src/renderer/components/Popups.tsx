import type { ReactNode } from 'react';
import { closePopup, useStore, type Popup } from '../store';
import { Dialog } from './Dialog';
import { HistoryView } from './History';
import { LibraryView } from './Library';
import { TasksView, WorkflowsView } from './Screens';
import { TrashView } from './Trash';
import { MemoryView } from './Memory';
import { GitHubPopup } from './GitHubPopup';
import { VercelPopup } from './VercelPopup';
import { PipelinePopup } from './PipelinePopup';

/**
 * Outside-click policy for every popup, chosen once here: a click on the
 * backdrop closes it. The popups never start a session or use a model, keep
 * their state while closed, and every destructive action in them (Thùng rác)
 * goes through its own confirmation, so closing loses nothing.
 */
const OUTSIDE = 'close' as const;

const POPUPS: Array<{ kind: Exclude<Popup, null>; title: string; body: () => ReactNode }> = [
  { kind: 'workflows', title: 'Workflows', body: () => <WorkflowsView /> },
  { kind: 'tasks', title: 'Tác vụ nền', body: () => <TasksView /> },
  { kind: 'history', title: 'Lịch sử', body: () => <HistoryView /> },
  { kind: 'library', title: 'Thư viện', body: () => <LibraryView /> },
  { kind: 'libraryPick', title: 'Chọn file từ Thư viện', body: () => <LibraryView picker /> },
  { kind: 'trash', title: 'Thùng rác', body: () => <TrashView /> },
  { kind: 'memory', title: 'Memory', body: () => <MemoryView /> },
  { kind: 'github', title: 'GitHub', body: () => <GitHubPopup /> },
  { kind: 'vercel', title: 'Vercel', body: () => <VercelPopup /> },
  { kind: 'pipeline', title: 'Pipeline', body: () => <PipelinePopup /> },
];

/** State.popup on top of Home or the chat (NAV-04): one shared Dialog per kind, mounted from its first open. */
export function Popups() {
  const popup = useStore((s) => s.popup);
  return (
    <>
      {POPUPS.map((p) => (
        <Dialog key={p.kind} title={p.title} open={popup === p.kind} onClose={closePopup} size="lg" outside={OUTSIDE} className={`popup-modal popup-${p.kind}`}>
          {p.body()}
        </Dialog>
      ))}
    </>
  );
}
