import { useCallback, useEffect, useMemo, useState } from 'react';
import { MACEDONIAN_ALPHABET } from '../data/words';
import {
  getDailyWord,
  getDailyQuota,
  markDailyWordCompleted,
  incrementExtraRound,
  getNextWord,
  DailyQuotaState,
} from '../services/wordService';
import {
  CategoryId,
  GameStatus,
  HintType,
  WordEntry,
  WordLengthFilter,
} from '../types/game';

// 6 distinct body parts drawn step by step:
// 1: Head, 2: Torso, 3: Left Arm, 4: Right Arm, 5: Left Leg, 6: Right Leg
export const MAX_MISTAKES = 6;

export interface FeedbackBanner {
  type: 'info' | 'warning' | 'error';
  message: string;
}

export type GameMode = 'daily' | 'free';

export function useHangman() {
  const [gameMode, setGameMode] = useState<GameMode>('daily');
  const [dailyQuota, setDailyQuota] = useState<DailyQuotaState>(getDailyQuota);
  const [category, setCategory] = useState<CategoryId>('all');
  const [lengthFilter, setLengthFilter] = useState<WordLengthFilter>('all');
  
  const [currentWord, setCurrentWord] = useState<WordEntry | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [guessedLetters, setGuessedLetters] = useState<Set<string>>(new Set());
  const [descriptionRevealed, setDescriptionRevealed] = useState(false);
  const [letterHintUsed, setLetterHintUsed] = useState(false);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Initial load
  useEffect(() => {
    async function init() {
      try {
        setIsLoading(true);
        const word = await getDailyWord();
        setCurrentWord(word);
      } catch (err) {
        setFeedback({ type: 'error', message: 'Грешка при вчитување на зборот.' });
      } finally {
        setIsLoading(false);
      }
    }
    init();
  }, []);

  const wordLetters = useMemo(
    () => currentWord?.word.split('') || [],
    [currentWord?.word]
  );

  const wrongLetters = useMemo(
    () =>
      [...guessedLetters].filter(
        (letter) => !currentWord?.word.includes(letter)
      ),
    [guessedLetters, currentWord?.word]
  );

  const mistakesCount = wrongLetters.length;

  const status: GameStatus = useMemo(() => {
    if (!currentWord) return 'playing';
    if (mistakesCount >= MAX_MISTAKES) return 'lost';
    const allRevealed = wordLetters.every((ch) => guessedLetters.has(ch));
    if (allRevealed) return 'won';
    return 'playing';
  }, [mistakesCount, wordLetters, guessedLetters, currentWord]);

  const switchGameMode = useCallback(async (mode: GameMode) => {
    setGameMode(mode);
    setFeedback(null);
    setGuessedLetters(new Set());
    setDescriptionRevealed(false);
    setLetterHintUsed(false);

    const quota = getDailyQuota();
    setDailyQuota(quota);

    try {
      setIsLoading(true);
      if (mode === 'daily') {
        const word = await getDailyWord();
        setCurrentWord(word);
      } else {
        if (quota.extraRoundsPlayed >= 3) {
          setFeedback({
            type: 'warning',
            message: 'Ги искористивте сите 3 дополнителни зборови за денес!',
          });
        } else {
          const word = await getNextWord(category, lengthFilter);
          setCurrentWord(word);
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', message: 'Грешка при промена на модот.' });
    } finally {
      setIsLoading(false);
    }
  }, [category, lengthFilter]);

  const startNewRound = useCallback(
    async (nextCategory: CategoryId = category, nextLength: WordLengthFilter = lengthFilter) => {
      const quota = getDailyQuota();
      setDailyQuota(quota);

      setGuessedLetters(new Set());
      setDescriptionRevealed(false);
      setLetterHintUsed(false);
      setFeedback(null);

      try {
        setIsLoading(true);
        if (gameMode === 'daily') {
          const daily = await getDailyWord();
          setCurrentWord(daily);
        } else {
          if (quota.extraRoundsPlayed >= 3) {
            setFeedback({
              type: 'warning',
              message: 'Ги искористивте сите 3 дополнителни зборови за денес!',
            });
            return;
          }
          const next = await getNextWord(nextCategory, nextLength, currentWord?.id);
          setCurrentWord(next);
        }
      } catch (err) {
        setFeedback({ type: 'error', message: 'Грешка при почнување нова рунда.' });
      } finally {
        setIsLoading(false);
      }
    },
    [gameMode, category, lengthFilter, currentWord?.id]
  );

  const changeCategory = useCallback(
    (newCategory: CategoryId) => {
      setCategory(newCategory);
      if (gameMode === 'free') {
        startNewRound(newCategory, lengthFilter);
      }
    },
    [gameMode, lengthFilter, startNewRound]
  );

  const changeLengthFilter = useCallback(
    (newLength: WordLengthFilter) => {
      setLengthFilter(newLength);
      if (gameMode === 'free') {
        startNewRound(category, newLength);
      }
    },
    [gameMode, category, startNewRound]
  );

  const guessLetter = useCallback(
    (rawInput: string) => {
      if (status !== 'playing' || !currentWord) return;
      if (gameMode === 'daily' && dailyQuota.dailyWordCompleted) return;
      if (gameMode === 'free' && dailyQuota.extraRoundsPlayed >= 3) return;

      const normalized = rawInput.trim().toUpperCase();
      if (!normalized) return;

      const char = normalized[normalized.length - 1];

      if (!MACEDONIAN_ALPHABET.has(char)) {
        setFeedback({
          type: 'warning',
          message: 'Внеси буква на македонска кирилица (А–Ш)!',
        });
        return;
      }

      if (guessedLetters.has(char)) {
        setFeedback({
          type: 'info',
          message: `Буквата „${char}“ е веќе искористена.`,
        });
        return;
      }

      setFeedback(null);
      const nextGuessed = new Set(guessedLetters);
      nextGuessed.add(char);
      setGuessedLetters(nextGuessed);

      const isWin = wordLetters.every((ch) => nextGuessed.has(ch));
      const nextMistakes = [...nextGuessed].filter(
        (l) => !currentWord.word.includes(l)
      ).length;

      if (isWin) {
        setStreak((s) => s + 1);
        if (gameMode === 'daily' && !dailyQuota.dailyWordCompleted) {
          const updated = markDailyWordCompleted();
          setDailyQuota(updated);
        } else if (gameMode === 'free') {
          const updated = incrementExtraRound();
          setDailyQuota(updated);
        }
      } else if (nextMistakes >= MAX_MISTAKES) {
        setStreak(0);
        if (gameMode === 'daily' && !dailyQuota.dailyWordCompleted) {
          const updated = markDailyWordCompleted();
          setDailyQuota(updated);
        } else if (gameMode === 'free') {
          const updated = incrementExtraRound();
          setDailyQuota(updated);
        }
      }
    },
    [status, gameMode, dailyQuota, guessedLetters, wordLetters, currentWord]
  );

  const applyHint = useCallback(
    (hintType: HintType) => {
      if (status !== 'playing' || !currentWord) return;

      if (hintType === 'description') {
        setDescriptionRevealed(true);
        return;
      }

      if (hintType === 'letter' && !letterHintUsed) {
        const unrevealed = wordLetters.filter((ch) => !guessedLetters.has(ch));
        if (unrevealed.length === 0) return;

        const randomLetter =
          unrevealed[Math.floor(Math.random() * unrevealed.length)];
        setLetterHintUsed(true);
        guessLetter(randomLetter);
      }
    },
    [status, letterHintUsed, wordLetters, guessedLetters, guessLetter, currentWord]
  );

  return {
    gameMode,
    dailyQuota,
    category,
    lengthFilter,
    currentWord,
    isLoading,
    guessedLetters,
    wrongLetters,
    mistakesCount,
    status,
    streak,
    feedback,
    descriptionRevealed,
    letterHintUsed,
    switchGameMode,
    changeCategory,
    changeLengthFilter,
    guessLetter,
    applyHint,
    startNewRound,
  };
}
