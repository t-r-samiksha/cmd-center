import { useEvents } from './useEvents';
import { usePrograms } from './usePrograms';
import { useCampaigns } from './useCampaigns';
import { useSales } from './useSales';
import type { InitiativeEntityKind } from './initiativeEntity';

export function useInitiativeEntity(kind: InitiativeEntityKind) {
  const eventsHook = useEvents();
  const programsHook = usePrograms();
  const campaignsHook = useCampaigns();
  const salesHook = useSales();

  if (kind === 'program') {
    return {
      items: programsHook.programs,
      loading: programsHook.loading,
      add: programsHook.addProgram,
      update: programsHook.updateProgram,
      delete: programsHook.deleteProgram,
    };
  }

  if (kind === 'campaign') {
    return {
      items: campaignsHook.campaigns,
      loading: campaignsHook.loading,
      add: campaignsHook.addCampaign,
      update: campaignsHook.updateCampaign,
      delete: campaignsHook.deleteCampaign,
    };
  }

  if (kind === 'sales') {
    return {
      items: salesHook.sales,
      loading: salesHook.loading,
      add: salesHook.addSale,
      update: salesHook.updateSale,
      delete: salesHook.deleteSale,
    };
  }

  return {
    items: eventsHook.events,
    loading: eventsHook.loading,
    add: eventsHook.addEvent,
    update: eventsHook.updateEvent,
    delete: eventsHook.deleteEvent,
  };
}
