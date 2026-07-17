'use client';

import EventBoard from '../EventBoard/EventBoard';

interface CampaignBoardProps {
  externalId?: string | null;
}

const CampaignBoard: React.FC<CampaignBoardProps> = ({ externalId }) => {
  return <EventBoard externalId={externalId} entityKind="campaign" />;
};

export default CampaignBoard;
