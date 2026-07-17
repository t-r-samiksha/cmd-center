'use client';

import { Suspense } from 'react';
import EventCalendar from '@/views/EventCalendar/EventCalendar';
import { useRouter } from 'next/navigation';

function CalendarPageContent() {
  const router = useRouter();
  return (
    <EventCalendar
      onOpenEvent={(id) => {
        router.push(`/events/${id}?from=calendar`);
      }}
      onOpenProgram={(id) => {
        router.push(`/programs/${id}?from=calendar`);
      }}
    />
  );
}

export default function CalendarPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40 }}>Loading calendar…</div>}>
      <CalendarPageContent />
    </Suspense>
  );
}
