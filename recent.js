// The last few things sent from this device, newest first.
export const LIMIT = 5;

export function addRecent(list, entry) {
  return [entry, ...list].slice(0, LIMIT);
}
