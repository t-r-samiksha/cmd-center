'use client';
import EventBoard from '@/views/EventBoard/EventBoard';
import { useParams } from 'next/navigation';

export default function EventDetailPage() {
  const params = useParams();
  const id = params.id as string;

  return <EventBoard externalId={id} />;
}
