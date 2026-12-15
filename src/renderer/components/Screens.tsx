import { IconTaskList } from './Icons';
import { TasksPanel } from './SidePanel';

export { WorkflowsScreen } from './Workflows';
export { FilesScreen } from './FileExplorer';

export function TasksScreen() {
  return (
    <div className="screen">
      <div className="screen-inner narrow">
        <div className="screen-head">
          <span className="screen-icon" aria-hidden="true">
            <IconTaskList size={20} />
          </span>
          <h1>Tác vụ nền</h1>
        </div>
        <div className="ui-card">
          <TasksPanel />
        </div>
      </div>
    </div>
  );
}
