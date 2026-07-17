'use client';
import ProgramBoard from '@/views/ProgramBoard/ProgramBoard';
import { useParams } from 'next/navigation';

export default function ProgramDetailPage() {
  const params = useParams();
  const id = params.id as string;

  return <ProgramBoard externalId={id} />;
}
