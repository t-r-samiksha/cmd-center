'use client';

import EventList from '../EventList/EventList';

interface ProgramListProps {
  onOpenProgram: (id: string) => void;
  hideToggle?: boolean;
}

const ProgramList: React.FC<ProgramListProps> = ({ onOpenProgram, hideToggle = false }) => {
  return (
    <EventList
      entityKind="program"
      onOpenEvent={onOpenProgram}
      initialView="board"
      layout="kanban"
      hideToggle={hideToggle}
    />
  );
};

export default ProgramList;
