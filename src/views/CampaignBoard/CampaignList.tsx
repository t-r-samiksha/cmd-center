'use client';

import EventList from '../EventList/EventList';

interface CampaignListProps {
  onOpenCampaign: (id: string) => void;
  hideToggle?: boolean;
}

const CampaignList: React.FC<CampaignListProps> = ({ onOpenCampaign, hideToggle = false }) => {
  return (
    <EventList
      entityKind="campaign"
      onOpenEvent={onOpenCampaign}
      initialView="board"
      layout="kanban"
      hideToggle={hideToggle}
    />
  );
};

export default CampaignList;
