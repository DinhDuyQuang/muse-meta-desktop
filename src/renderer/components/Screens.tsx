import type { ReactNode } from 'react';
import { IconFiles, IconTaskList, IconWorkflow } from './Icons';
import { TasksPanel } from './SidePanel';

function Placeholder({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="screen">
      <div className="screen-inner">
        <div className="screen-head">
          <h1>{title}</h1>
        </div>
        <div className="ui-card placeholder">
          <span className="placeholder-icon" aria-hidden="true">
            {icon}
          </span>
          <h2>{title}</h2>
          <p className="muted">Màn hình này sẽ có trong bản cập nhật kế tiếp của v0.4.</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function WorkflowsScreen() {
  return (
    <Placeholder icon={<IconWorkflow size={28} />} title="Workflows">
      <p className="small muted">Trong lúc chờ, tiến độ workflow của mỗi session hiện ngay trong khung chat và trên Dashboard.</p>
    </Placeholder>
  );
}

export function FilesScreen() {
  return <Placeholder icon={<IconFiles size={28} />} title="File Explorer" />;
}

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
