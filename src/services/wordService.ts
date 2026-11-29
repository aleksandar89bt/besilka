import { WORDS_DATABASE } from '../data/words';
import { CategoryId, WordEntry, WordLengthFilter } from '../types/game';

const USED_WORDS_STORAGE_KEY = 'pgz_used_word_ids_v1';
const DAILY_QUOTA_STORAGE_KEY = 'pgz_daily_quota_v4';
const USED_DAILY_WORDS_STORAGE_KEY = 'pgz_used_daily_word_ids_v1';

export interface DailyQuotaState {
  date: string;
  dailyWordCompleted: boolean;
  extraRoundsPlayed: number; // 0 to 3
  bonusRoundsEarned: number;
  dailyWordId?: string;
}

function getUsedWordIds(): Set<string> {
  try {
    const raw = localStorage.getItem(USED_WORDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function saveUsedWordIds(ids: Set<string>): void {
  try {
    localStorage.setItem(USED_WORDS_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage quota errors
  }
}

function getUsedDailyWordIds(): Set<string> {
  try {
    const raw = localStorage.getItem(USED_DAILY_WORDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function saveUsedDailyWordIds(ids: Set<string>): void {
  try {
    localStorage.setItem(USED_DAILY_WORDS_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {}
}

export function getDailyWord(): WordEntry {
  const quota = getDailyQuota();
  if (quota.dailyWordId) {
    const found = WORDS_DATABASE.find((w) => w.id === quota.dailyWordId);
    if (found) return found;
  }

  const usedDailyIds = getUsedDailyWordIds();
  let available = WORDS_DATABASE.filter((w) => !usedDailyIds.has(w.id));

  // If all words have been used as daily words, reset the daily used pool
  if (available.length === 0) {
    usedDailyIds.clear();
    saveUsedDailyWordIds(usedDailyIds);
    available = [...WORDS_DATABASE];
  }

  const today = quota.date;
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = (hash << 5) - hash + today.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % available.length;
  const chosen = available[index];

  usedDailyIds.add(chosen.id);
  saveUsedDailyWordIds(usedDailyIds);

  quota.dailyWordId = chosen.id;
  saveDailyQuota(quota);

  return chosen;
}

export function getDailyQuota(): DailyQuotaState {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(DAILY_QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === today) {
        return parsed;
      }
    }
  } catch {}

  const fresh: DailyQuotaState = {
    date: today,
    dailyWordCompleted: false,
    extraRoundsPlayed: 0,
    bonusRoundsEarned: 0,
  };
  saveDailyQuota(fresh);
  return fresh;
}

export function saveDailyQuota(state: DailyQuotaState): void {
  try {
    localStorage.setItem(DAILY_QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function markDailyWordCompleted(): DailyQuotaState {
  const quota = getDailyQuota();
  quota.dailyWordCompleted = true;
  saveDailyQuota(quota);
  return quota;
}

export function incrementExtraRound(): DailyQuotaState {
  const quota = getDailyQuota();
  quota.extraRoundsPlayed = Math.min(3, quota.extraRoundsPlayed + 1);
  saveDailyQuota(quota);
  return quota;
}

export function filterWords(
  category: CategoryId,
  lengthFilter: WordLengthFilter
): WordEntry[] {
  return WORDS_DATABASE.filter((entry) => {
    const matchesCategory = category === 'all' || entry.category === category;
    const len = entry.word.length;
    const matchesLength =
      lengthFilter === 'all'
        ? true
        : lengthFilter === '8+'
        ? len >= 8
        : len === lengthFilter;

    return matchesCategory && matchesLength;
  });
}

/**
 * Selects a random word matching category & length while avoiding
 * previously played words until the matching pool is exhausted.
 */
export function getNextWord(
  category: CategoryId,
  lengthFilter: WordLengthFilter,
  excludeWordId?: string
): WordEntry {
  let pool = filterWords(category, lengthFilter);

  // Fallback to entire database if an exact combination has 0 words
  if (pool.length === 0) {
    pool = [...WORDS_DATABASE];
  }

  const usedIds = getUsedWordIds();
  let available = pool.filter((w) => !usedIds.has(w.id) && w.id !== excludeWordId);

  // If all words in this filtered pool have been used, reset history for this pool
  if (available.length === 0) {
    const poolIds = new Set(pool.map((w) => w.id));
    for (const id of poolIds) {
      usedIds.delete(id);
    }
    saveUsedWordIds(usedIds);

    available = pool.filter((w) => w.id !== excludeWordId);
    if (available.length === 0) {
      available = pool;
    }
  }

  const chosen = available[Math.floor(Math.random() * available.length)];
  usedIds.add(chosen.id);
  saveUsedWordIds(usedIds);

  return chosen;
}
