'use client';

import CampaignList from '@/views/CampaignBoard/CampaignList';
import { useRouter } from 'next/navigation';

export default function CampaignPage() {
  const router = useRouter();
  return (
    <CampaignList onOpenCampaign={(id) => router.push(`/campaigns/${id}`)} />
  );
}
