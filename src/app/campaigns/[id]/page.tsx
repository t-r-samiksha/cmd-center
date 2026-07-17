'use client';

import CampaignBoard from '@/views/CampaignBoard/CampaignBoard';
import { useParams } from 'next/navigation';

export default function CampaignDetailPage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : null;
  return <CampaignBoard externalId={id} />;
}
