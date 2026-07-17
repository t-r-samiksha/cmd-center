import TasksView from '@/views/Tasks/TasksView';
import { Metadata } from 'next';
import { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'Tasks | Command Center',
  description: 'Unified task board for HiDevs Command Center',
};

export default function TasksPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}>
      <TasksView />
    </Suspense>
  );
}
