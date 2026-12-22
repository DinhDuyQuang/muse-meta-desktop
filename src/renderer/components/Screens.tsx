import { TasksPanel } from './SidePanel';

export { WorkflowsView } from './Workflows';

/** Tác vụ nền popup body (the popup carries the title). */
export function TasksView() {
  return (
    <div className="ui-card">
      <TasksPanel />
    </div>
  );
}
