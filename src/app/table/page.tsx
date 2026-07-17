'use client';
import EventList from '@/views/EventList/EventList';
import { useRouter } from 'next/navigation';

export default function EventTablePage() {
  const router = useRouter();
  return (
    <EventList
      initialView="table"
      layout="kanban"
      onOpenEvent={(id) => router.push(`/events/${id}`)}
    />
  );
}