'use client';

import EventBoard from '../EventBoard/EventBoard';

interface ProgramBoardProps {
  externalId?: string | null;
}

const ProgramBoard: React.FC<ProgramBoardProps> = ({ externalId }) => {
  return <EventBoard externalId={externalId} entityKind="program" />;
};

export default ProgramBoard;
