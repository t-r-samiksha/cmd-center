export interface FormConfigField {
  id: string;
  label?: string;
  type?: string;
  options?: string[] | string;
}

export function normalizeFormFieldOptions(options: unknown): string[] {
  if (Array.isArray(options)) {
    return options.map((o) => String(o).trim()).filter(Boolean);
  }
  if (typeof options === 'string') {
    return options
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeFormFields(raw: unknown): FormConfigField[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((f) => {
    const field = f as FormConfigField;
    return {
      ...field,
      options: normalizeFormFieldOptions(field.options),
    };
  });
}

export function findFormField(
  formConfig: FormConfigField[],
  fieldId: string,
  labelMatchers: string[] = []
): FormConfigField | undefined {
  const byId = formConfig.find((f) => f.id === fieldId);
  if (byId) return byId;
  return formConfig.find((f) => {
    const label = f.label?.trim().toLowerCase() || '';
    return labelMatchers.some((m) => label === m);
  });
}

/** Dropdown options from event form config, preserving legacy values once. */
export function resolveConfiguredOptions(
  formConfig: FormConfigField[],
  fieldId: string,
  labelMatchers: string[] = [],
  legacyValues: string[] = []
): string[] {
  const field = findFormField(formConfig, fieldId, labelMatchers);
  const configOptions = normalizeFormFieldOptions(field?.options);
  const seen = new Set<string>();
  const out: string[] = [];

  const add = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  configOptions.forEach(add);
  legacyValues.forEach(add);
  return out.sort((a, b) => a.localeCompare(b));
}

export function getMarketingLocationOptions(
  formConfig: FormConfigField[],
  legacyValues: string[] = []
): string[] {
  const cityOptions = resolveConfiguredOptions(formConfig, 'if4', ['location (city)', 'city'], []);
  const partneredOptions = resolveConfiguredOptions(
    formConfig,
    'if3',
    ['partnered locations', 'place name'],
    []
  );
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };
  [...cityOptions, ...partneredOptions, ...legacyValues].forEach(add);
  return out.sort((a, b) => a.localeCompare(b));
}

export function getMarketingEventTypeOptions(
  formConfig: FormConfigField[],
  legacyValues: string[] = []
): string[] {
  return resolveConfiguredOptions(formConfig, 'eventType', ['type of event'], legacyValues);
}

export const DEFAULT_INITIATIVE_FORM_FIELDS: FormConfigField[] = [
  { id: 'if1', label: 'Collaborations', type: 'dropdown', options: [] },
  { id: 'if3', label: 'Partnered Locations', type: 'dropdown', options: [] },
  { id: 'if4', label: 'Location (City)', type: 'dropdown', options: [] },
  {
    id: 'eventType',
    label: 'Type of Event',
    type: 'dropdown',
    options: ['Workshop', 'Talk', 'Meetup'],
  },
  {
    id: 'funding',
    label: 'Funding',
    type: 'dropdown',
    options: ['Self-funded', 'Sponsored'],
  },
  {
    id: 'audience',
    label: 'Audience',
    type: 'dropdown',
    options: ['Open', 'College', 'Community'],
  },
  {
    id: 'eventMode',
    label: 'Channel (Online/Offline)',
    type: 'dropdown',
    options: ['Offline', 'Online', 'Both'],
  },
];

/** Initiative form fields that cannot be deleted from the form config. */
export const PROTECTED_INITIATIVE_FORM_FIELD_IDS = new Set([
  'funding',
  'audience',
  'eventType',
  'eventMode',
]);

const PROTECTED_FIELD_LABELS: Record<string, string> = {
  funding: 'Funding',
  audience: 'Audience',
  eventType: 'Type of Event (Format)',
  eventMode: 'Channel (Online/Offline)',
};

export function isProtectedInitiativeFormField(fieldId: string): boolean {
  return PROTECTED_INITIATIVE_FORM_FIELD_IDS.has(fieldId);
}

export function protectedInitiativeFormFieldWarning(fieldId: string): string {
  const label = PROTECTED_FIELD_LABELS[fieldId] || fieldId;
  return `"${label}" is a required field and cannot be deleted. You can edit its options instead.`;
}

/** Ensure ARS-required fields exist in saved initiative form config. */
export function ensureInitiativeArsFields(loaded: FormConfigField[]): FormConfigField[] {
  const fields = [...loaded];
  const ensureField = (field: FormConfigField) => {
    if (!fields.some((f) => f.id === field.id)) fields.push(field);
  };

  for (const field of DEFAULT_INITIATIVE_FORM_FIELDS) {
    if (PROTECTED_INITIATIVE_FORM_FIELD_IDS.has(field.id)) {
      ensureField(field);
    }
  }

  return fields;
}
