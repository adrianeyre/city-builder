/**
 * The City menu: one side sheet holding the HUD's management panels as tabs (see
 * `CityMenu.svelte`). Each section is still a `Dialog` in the store, so `openDialog('budget')`
 * opens the menu at the budget, and choosing another tab is just opening another dialog.
 */
import type { Dialog } from '../store';
import type { IconName } from '../lineIcons';

export const HUB_SECTIONS = [
  'overview',
  'advisors',
  'budget',
  'disasters',
  'saves',
  'newCity',
  'explorer',
  'settings',
] as const satisfies readonly Dialog[];

export type HubSection = (typeof HUB_SECTIONS)[number];

export function isHubSection(dialog: Dialog | null): dialog is HubSection {
  return dialog !== null && (HUB_SECTIONS as readonly Dialog[]).includes(dialog);
}

export interface HubSectionInfo {
  readonly label: string;
  /** The heading, when it is not the label. */
  readonly title?: string;
  readonly closeLabel: string;
  readonly icon: IconName;
}

/** The tabs' labels, headings and icons, in the order they are listed. */
export const HUB_INFO: Readonly<Record<HubSection, HubSectionInfo>> = {
  overview: {
    label: 'Overview',
    title: 'City overview',
    closeLabel: 'Close the overview',
    icon: 'overview',
  },
  advisors: { label: 'Advisors', closeLabel: 'Close the advisors', icon: 'advisors' },
  budget: { label: 'Budget', closeLabel: 'Close the budget', icon: 'budget' },
  disasters: { label: 'Disasters', closeLabel: 'Close the disasters menu', icon: 'disasters' },
  saves: {
    label: 'Save & load',
    title: 'Save and load',
    closeLabel: 'Close save and load',
    icon: 'saves',
  },
  newCity: {
    label: 'New city',
    closeLabel: 'Close without starting a new city',
    icon: 'newCity',
  },
  explorer: {
    label: 'Explorer',
    title: 'Explorer: Figure and Outfit',
    closeLabel: 'Close the Explorer',
    icon: 'explorer',
  },
  settings: { label: 'Settings', closeLabel: 'Close the settings', icon: 'settings' },
};
