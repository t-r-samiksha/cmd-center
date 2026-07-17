'use client';

import ProgramList from '@/views/ProgramBoard/ProgramList';
import { useRouter } from 'next/navigation';

export default function ProgramPage() {
  const router = useRouter();
  return (
    <ProgramList onOpenProgram={(id) => router.push(`/programs/${id}`)} />
  );
}
