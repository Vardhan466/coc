import type { UserProfile } from '../types';

export interface LocalAuthResult {
  success: boolean;
  user?: UserProfile;
  error?: string;
}

const LOCAL_STORAGE_USER_KEY = 'coc_auth_user';

export function getLocalActiveUser(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as UserProfile;
      }
    }
  } catch {}
  return null;
}

export function saveLocalActiveUser(profile: UserProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_USER_KEY, JSON.stringify(profile));
    localStorage.setItem('coc_is_authenticated', 'true');
  } catch {}
}

export function clearLocalActiveUser(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LOCAL_STORAGE_USER_KEY);
    localStorage.removeItem('coc_is_authenticated');
  } catch {}
}
