export interface StoredUser {
  email: string;
  plan_type: string;
  trial_expired: boolean;
  trial_start_date: string | null;
}

const KEY = "nexus_user";

export function getStoredUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredUser;
  } catch {
    return null;
  }
}

export function setStoredUser(user: StoredUser): void {
  localStorage.setItem(KEY, JSON.stringify(user));
}

export function clearStoredUser(): void {
  localStorage.removeItem(KEY);
}
