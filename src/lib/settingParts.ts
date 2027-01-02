import { msg } from "./i18n/msg";

/**
 * The groups of Settings (WCW-223). The list behind Today's Settings button opens one at a time
 * (`/app/settings?show=look`), so a screen holds what you came for; without `show` they are all
 * there, one under the other.
 */
const TITLES = {
  picture: msg("Your picture"),
  language: msg("Language"),
  look: msg("Appearance"),
  time: msg("Calendar and time"),
  home: msg("Today and start screen"),
  about: msg("About you"),
  features: msg("Features you use"),
} as const;

export type SettingPart = keyof typeof TITLES;
export const SETTING_PARTS = Object.keys(TITLES) as SettingPart[];

export const settingPart = (show: string | null): SettingPart | null => (show && Object.hasOwn(TITLES, show) ? (show as SettingPart) : null);
export const partTitle = (part: SettingPart): string => TITLES[part];
export const partHref = (part: SettingPart) => `/app/settings?show=${part}`;
