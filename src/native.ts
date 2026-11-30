import * as v from 'valibot';
// The Android side of Calm TV, when running inside the TV app (android/).
// In a desktop browser there is no bridge, and launches stay faked.

interface CalmTvNative {
  /** JSON: [{ pkg, label }] of installed TV apps. */
  apps(): string;
  /** Opens an installed app; false if it isn't installed. */
  launch(pkg: string): boolean;
  /** An installed app's own icon as a PNG data URL, or "" (newer TV apps only). */
  appIcon?(pkg: string): string;
  /** Opens Android's own TV settings. */
  openSettings(): void;
  /** Switches to Google's home screen until Calm TV is opened again. */
  openGoogleHome(): void;
  /** True while Calm TV is the app on screen. */
  isInFront?(): boolean;
  /** Shows the doorbell video in a small window over the current app; false if it can't. */
  showDoorbell?(): boolean;
  /** The same, sized and placed by JSON { size, center, pause } (see DoorbellLook); newer TV apps only. */
  showDoorbellWith?(look: string): boolean;
  /** A door pop-up in the corner over the current app, JSON { id, name, left, stay }; false if it can't. */
  showDoor?(json: string): boolean;
  /** Takes away a door's pop-up that stays ("left open"), by the id it was shown with. */
  hideDoor?(id: string): void;
  /** Home Assistant's address saved on the TV, or "". */
  getHaUrl?(): string;
  /** Saves Home Assistant's address; returns the cleaned-up address, or "" if invalid. */
  setHaUrl?(url: string): string;
  /** JSON: { source, text } with calm-tv.json's contents, or { error }. */
  loadConfig?(): string;
  /** Music Assistant's address and token given with adb, as JSON { url, token }, once; "" if none. */
  takeMaSetup?(): string;
  /** Whether the Home button service (an accessibility service) is on; Android turns it off on every update. */
  homeServiceOn?(): boolean;
  /** When the app was installed or last updated (ms since 1970). */
  installedAt?(): number;
  /** Opens the TV's accessibility settings, where the Home button service is switched on. */
  openAccessibilitySettings?(): void;
  /** True on a Fire TV (Fire OS), false on Android TV / Google TV. */
  isFireTv?(): boolean;
  /** A Home Assistant long-lived access token given with adb, or "" to use HA's sign-in page. */
  haToken?(): string;
  /** Forgets that token. */
  forgetHaToken?(): void;
  /** The address of Bing's photo of the day (1920×1080), or "" if it couldn't be found yet. */
  bingWallpaper?(): string;
  /** The name the TV was given in its own settings, or "". */
  deviceName?(): string;
  /** Opens Google Play, or Amazon's Appstore on a Fire TV; false if there's no store. */
  openStore?(): boolean;
  /** Opens the TV's own search; false if it has none an app can open. */
  openSearch?(): boolean;
}

declare global {
  interface Window {
    CalmTvNative?: CalmTvNative;
  }
}

export const native: CalmTvNative | undefined = window.CalmTvNative;

/** What the TV app's apps() returns. */
const InstalledApps = v.array(v.object({ pkg: v.string(), label: v.optional(v.string()) }));

/** Installed TV apps (package and name), or null when not running on the TV. */
export function installedApps(): { pkg: string; label: string }[] | null {
  if (!native) return null;

  try {
    return v.parse(InstalledApps, JSON.parse(native.apps())).map((a) => ({ pkg: a.pkg, label: a.label ?? a.pkg }));
  } catch {
    return null;
  }
}

