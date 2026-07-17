import TasksDashboardView from '@/views/Tasks/TasksDashboardView';
import { Metadata } from 'next';
import { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'Tasks Dashboard | Command Center',
  description: 'Tasks dashboard for HiDevs Command Center',
};

export default function TasksDashboardPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading tasks…</div>}>
      <TasksDashboardView />
    </Suspense>
  );
}
