import { supabase } from '../lib/supabase';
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

/**
 * Fetches a daily word. For thousands of words, we fetch all IDs 
 * to use the same deterministic hashing logic.
 */
export async function getDailyWord(): Promise<WordEntry> {
  const quota = getDailyQuota();
  
  if (quota.dailyWordId) {
    const { data } = await supabase
      .from('words')
      .select('*')
      .eq('id', quota.dailyWordId)
      .single();
    if (data) return data;
  }

  // Fetch all IDs to maintain deterministic selection across thousands of words
  const { data: allWords, error } = await supabase
    .from('words')
    .select('id')
    .order('id', { ascending: true });

  if (error || !allWords || allWords.length === 0) {
    throw new Error('Could not fetch words from Supabase');
  }

  const usedDailyIds = getUsedDailyWordIds();
  let available = allWords.filter((w) => !usedDailyIds.has(w.id));

  if (available.length === 0) {
    usedDailyIds.clear();
    saveUsedDailyWordIds(usedDailyIds);
    available = allWords;
  }

  const today = quota.date;
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = (hash << 5) - hash + today.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % available.length;
  const chosenId = available[index].id;

  const { data: chosenWord } = await supabase
    .from('words')
    .select('*')
    .eq('id', chosenId)
    .single();

  if (!chosenWord) throw new Error('Selected daily word not found');

  usedDailyIds.add(chosenId);
  saveUsedDailyWordIds(usedDailyIds);

  quota.dailyWordId = chosenId;
  saveDailyQuota(quota);

  return chosenWord;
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

/**
 * Selects a random word matching category & length from Supabase.
 */
export async function getNextWord(
  category: CategoryId,
  lengthFilter: WordLengthFilter,
  excludeWordId?: string
): Promise<WordEntry> {
  let query = supabase.from('words').select('*');

  if (category !== 'all') {
    query = query.eq('category', category);
  }

  if (lengthFilter !== 'all') {
    if (lengthFilter === '8+') {
      query = query.gte('length', 8);
    } else {
      query = query.eq('length', lengthFilter);
    }
  }

  const { data: pool, error } = await query;

  if (error || !pool || pool.length === 0) {
    // Fallback: get any random word if pool is empty
    const { data: fallback } = await supabase.from('words').select('*').limit(1).single();
    if (!fallback) throw new Error('No words found in database');
    return fallback;
  }

  const usedIds = getUsedWordIds();
  let available = pool.filter((w) => !usedIds.has(w.id) && w.id !== excludeWordId);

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
