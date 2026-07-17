'use client';
import EventList from '@/views/EventList/EventList';
import { useRouter } from 'next/navigation';

export default function EventsPage() {
  const router = useRouter();
  return (
    <EventList 
      onOpenEvent={(id) => router.push(`/events/${id}`)}
      initialView="board"
      layout="kanban"
    />
  );
}
