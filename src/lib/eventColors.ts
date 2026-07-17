export const resolveEventColor = (event: any, formConfig: any[]) => {
  // Try Partnered Locations (if3) first
  if (event.if3 || event.partneredLocations) {
    const val = event.if3 || event.partneredLocations;
    const field = formConfig.find(f => f.id === 'if3' || f.label === 'Partnered Locations');
    if (field && field.optionColors && field.optionColors[val]) {
      return field.optionColors[val];
    }
  }

  // Try Location (City) (if4) next
  if (event.if4 || event.city) {
    const val = event.if4 || event.city;
    const field = formConfig.find(f => f.id === 'if4' || f.label === 'Location (City)');
    if (field && field.optionColors && field.optionColors[val]) {
      return field.optionColors[val];
    }
  }

  // Try custom fields directly by name just in case
  const customFields = event.customFields || {};
  for (const field of formConfig) {
    if (field.type === 'dropdown' && field.optionColors) {
      const val = event[field.id] || customFields[field.id] || event[field.label] || customFields[field.label];
      if (val && field.optionColors[val]) {
        // We only return this if it's explicitly if3/if4, or if we want a fallback to any dropdown color.
        // For strict adherence to the requirements, let's keep it specific to if3 and if4, but 
        // allow fallback to any other configured dropdown color if if3/if4 don't have a color.
        return field.optionColors[val];
      }
    }
  }

  return null; // Return null so the caller can use a default color
};
