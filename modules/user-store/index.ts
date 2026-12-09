import {
  requireOptionalNativeModule,
  type EventEmitter,
} from "expo-modules-core";
import type {
  DailyProgress,
  DeckEntryRow,
  DeckKind,
  DeckRow,
  FsrsCardRow,
  ReviewHistoryRow,
  UserStoreData,
} from "@/db/schema";

// SwiftData store for user data on iOS 17+, synced through CloudKit when enabled.
// See ios/UserStoreActor.swift for what each call does.
type UserStoreEvents = {
  // A CloudKit import or export finished (epoch ms)
  onSync: (event: { lastSync: number }) => void;
  // Data from another device was merged in
  onRemoteChange: () => void;
};

export interface UserStoreNative extends EventEmitter<UserStoreEvents> {
  configure(sync: boolean): Promise<void>;
  lastSync(): number | null;

  listDecks(kind: DeckKind): Promise<DeckRow[]>;
  getDeck(kind: DeckKind, deckId: number): Promise<DeckRow | null>;
  createDeck(kind: DeckKind, name: string): Promise<number>;
  renameDeck(kind: DeckKind, deckId: number, name: string): Promise<void>;
  deleteDeck(kind: DeckKind, deckId: number): Promise<void>;

  listEntries(kind: DeckKind, deckId: number): Promise<DeckEntryRow[]>;
  addEntries(kind: DeckKind, deckId: number, items: string[]): Promise<void>;
  removeEntry(kind: DeckKind, deckId: number, item: string): Promise<void>;

  getCards(practiceType: number, keys: string[] | null): Promise<FsrsCardRow[]>;
  upsertCard(row: FsrsCardRow): Promise<void>;
  countCardsByStatus(): Promise<Record<string, number>>;

  addReview(row: ReviewHistoryRow): Promise<void>;
  getReviews(
    key: string,
    practiceType: number,
    limit: number,
  ): Promise<ReviewHistoryRow[]>;
  countReviews(since: number, minGrade: number): Promise<number>;
  reviewDayCounts(
    since: number,
    until: number,
  ): Promise<Record<string, number>>;
  todayProgress(
    since: number,
    practiceType: number | null,
  ): Promise<DailyProgress>;

  exportAll(): Promise<UserStoreData>;
  importAll(data: UserStoreData): Promise<void>;
}

// null on Android, where user data stays in SQLite
export default requireOptionalNativeModule<UserStoreNative>("UserStore");
