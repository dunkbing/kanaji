import { create } from "zustand";
import type { FsrsCard, FsrsRating, PracticeType, LetterDeck } from "@/types";

export interface PracticeItem {
  key: string;
  character: string;
  isNew: boolean;
}

interface PracticeState {
  // Current session
  isActive: boolean;
  currentDeck: LetterDeck | null;
  practiceType: PracticeType;

  // Queue
  queue: PracticeItem[];
  currentIndex: number;

  // Stats for current session
  correctCount: number;
  incorrectCount: number;
  totalReviewed: number;

  // Current card state
  currentCard: FsrsCard | null;
  showAnswer: boolean;
  mistakes: number;
  startTime: number | null;

  // Actions
  startSession: (
    deck: LetterDeck,
    practiceType: PracticeType,
    items: PracticeItem[],
  ) => void;
  endSession: () => void;
  setCurrentCard: (card: FsrsCard | null) => void;
  setShowAnswer: (show: boolean) => void;
  recordAnswer: (rating: FsrsRating) => void;
  addMistake: () => void;
  nextItem: () => void;
  resetSession: () => void;
}

export const usePracticeStore = create<PracticeState>((set, get) => ({
  // Initial state
  isActive: false,
  currentDeck: null,
  practiceType: "writing",
  queue: [],
  currentIndex: 0,
  correctCount: 0,
  incorrectCount: 0,
  totalReviewed: 0,
  currentCard: null,
  showAnswer: false,
  mistakes: 0,
  startTime: null,

  // Actions
  startSession: (deck, practiceType, items) => {
    set({
      isActive: true,
      currentDeck: deck,
      practiceType,
      queue: items,
      currentIndex: 0,
      correctCount: 0,
      incorrectCount: 0,
      totalReviewed: 0,
      currentCard: null,
      showAnswer: false,
      mistakes: 0,
      startTime: Date.now(),
    });
  },

  endSession: () => {
    set({
      isActive: false,
      currentDeck: null,
      queue: [],
      currentIndex: 0,
      currentCard: null,
      showAnswer: false,
      mistakes: 0,
      startTime: null,
    });
  },

  setCurrentCard: (card) => {
    set({ currentCard: card });
  },

  setShowAnswer: (show) => {
    set({ showAnswer: show });
  },

  recordAnswer: (rating) => {
    const { correctCount, incorrectCount, totalReviewed } = get();
    const isCorrect = rating === "good" || rating === "easy";

    set({
      correctCount: isCorrect ? correctCount + 1 : correctCount,
      incorrectCount: !isCorrect ? incorrectCount + 1 : incorrectCount,
      totalReviewed: totalReviewed + 1,
    });
  },

  addMistake: () => {
    set((state) => ({ mistakes: state.mistakes + 1 }));
  },

  nextItem: () => {
    const { currentIndex, queue } = get();
    if (currentIndex < queue.length - 1) {
      set({
        currentIndex: currentIndex + 1,
        showAnswer: false,
        mistakes: 0,
        startTime: Date.now(),
      });
    }
  },

  resetSession: () => {
    set({
      isActive: false,
      currentDeck: null,
      practiceType: "writing",
      queue: [],
      currentIndex: 0,
      correctCount: 0,
      incorrectCount: 0,
      totalReviewed: 0,
      currentCard: null,
      showAnswer: false,
      mistakes: 0,
      startTime: null,
    });
  },
}));
