/** localStorage key for "the welcome card was dismissed" in one project. */
export function welcomeStorageKey(projectKey: string): string {
  return `pb:welcome-dismissed:${projectKey}`;
}

export function isWelcomeDismissed(storageKey: string): boolean {
  try {
    return window.localStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

export function rememberWelcomeDismissed(storageKey: string): void {
  try {
    window.localStorage.setItem(storageKey, '1');
  } catch {
    // Storage unavailable (private mode, quota): the card just comes back next time.
  }
}
