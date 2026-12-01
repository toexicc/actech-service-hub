/** Kiosk times are Manila hour/minute values; no grace period for new tap-ins. */
export function isLateTapIn(action: string, hour: number, minute: number): boolean {
  return action === "in" && (hour > 10 || (hour === 10 && minute > 0));
}