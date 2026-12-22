import type { ReactNode } from 'react';
import { closePopup, useStore, type Popup } from '../store';
import { Dialog } from './Dialog';
import { HistoryView } from './History';
import { TasksView, WorkflowsView } from './Screens';

/**
 * Outside-click policy for every popup, chosen once here: a click on the
 * backdrop closes it. All popups are read-only views (they never start a
 * session or use a model) and keep their state while closed, so closing
 * loses nothing.
 */
const OUTSIDE = 'close' as const;

const POPUPS: Array<{ kind: Exclude<Popup, null>; title: string; body: () => ReactNode }> = [
  { kind: 'workflows', title: 'Workflows', body: () => <WorkflowsView /> },
  { kind: 'tasks', title: 'Tác vụ nền', body: () => <TasksView /> },
  { kind: 'history', title: 'Lịch sử', body: () => <HistoryView /> },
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
