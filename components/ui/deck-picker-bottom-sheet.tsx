import { useCallback, useImperativeHandle, forwardRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { BottomSheet, RNHostView } from "@expo/ui";
import { presentationBackground } from "@expo/ui/swift-ui/modifiers";

import { ThemedText } from "@/components/themed-text";
import { Button } from "@/components/ui/button";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  getAllLetterDecks,
  getAllVocabDecks,
  addLetterDeckEntry,
  addVocabDeckEntry,
} from "@/db";
import type { LetterDeck, VocabDeck } from "@/types";

export type DeckType = "letter" | "vocab";

export interface DeckPickerBottomSheetRef {
  openForCharacter: (character: string) => void;
  openForVocab: (vocabId: number) => void;
  close: () => void;
}

interface DeckPickerBottomSheetProps {
  onAdded?: () => void;
}

export const DeckPickerBottomSheet = forwardRef<
  DeckPickerBottomSheetRef,
  DeckPickerBottomSheetProps
>(function DeckPickerBottomSheet({ onAdded }, ref) {
  const { t } = useTranslation();
  const router = useRouter();
  const sheetBgColor = useThemeColor({}, "sheetBackground");
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const sheetHeight = Math.round(windowHeight * 0.6);
  // Leave room for the drag indicator + bottom safe-area inset so the
  // scrollable content isn't clipped by the sheet's bottom edge.
  const sheetContentHeight = sheetHeight - 64;
  // matchContents sizes the host to its content, so give it an explicit
  // width (full sheet width minus the host's 16pt side padding).
  const sheetContentWidth = windowWidth - 32;

  const [isPresented, setIsPresented] = useState(false);
  const [deckType, setDeckType] = useState<DeckType>("letter");
  const [letterDecks, setLetterDecks] = useState<LetterDeck[]>([]);
  const [vocabDecks, setVocabDecks] = useState<VocabDeck[]>([]);
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(
    null,
  );
  const [selectedVocabId, setSelectedVocabId] = useState<number | null>(null);

  const openForCharacter = useCallback(async (character: string) => {
    setDeckType("letter");
    setSelectedCharacter(character);
    setSelectedVocabId(null);
    const decks = await getAllLetterDecks();
    setLetterDecks(decks);
    setIsPresented(true);
  }, []);

  const openForVocab = useCallback(async (vocabId: number) => {
    setDeckType("vocab");
    setSelectedVocabId(vocabId);
    setSelectedCharacter(null);
    const decks = await getAllVocabDecks();
    setVocabDecks(decks);
    setIsPresented(true);
  }, []);

  const close = useCallback(() => {
    setIsPresented(false);
  }, []);

  useImperativeHandle(ref, () => ({
    openForCharacter,
    openForVocab,
    close,
  }));

  const handleDeckSelect = useCallback(
    async (deckId: number) => {
      try {
        if (deckType === "letter" && selectedCharacter) {
          await addLetterDeckEntry(deckId, selectedCharacter);
        } else if (deckType === "vocab" && selectedVocabId !== null) {
          await addVocabDeckEntry(deckId, selectedVocabId);
        }
        setIsPresented(false);
        onAdded?.();
      } catch (error) {
        console.error("Failed to add to deck:", error);
      }
    },
    [deckType, selectedCharacter, selectedVocabId, onAdded],
  );

  const handleCreateDeck = useCallback(() => {
    setIsPresented(false);
    if (deckType === "vocab") {
      router.push("/deck/create?type=vocab");
    } else {
      router.push("/deck/create");
    }
  }, [deckType, router]);

  const decks = deckType === "letter" ? letterDecks : vocabDecks;
  const emptyMessage =
    deckType === "letter" ? t("decks.emptyDeck") : t("decks.noVocabDecks");

  return (
    <BottomSheet
      isPresented={isPresented}
      onDismiss={() => setIsPresented(false)}
      snapPoints={[{ height: sheetHeight }]}
      modifiers={
        Platform.OS === "ios"
          ? [presentationBackground(sheetBgColor)]
          : undefined
      }
    >
      <RNHostView matchContents>
        <View
          style={[
            styles.sheetContainer,
            {
              width: sheetContentWidth,
              height: sheetContentHeight,
              backgroundColor: sheetBgColor,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <ThemedText style={styles.sheetTitle}>
              {t("kanji.addToDeck")}
            </ThemedText>
          </View>
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
          >
            {decks.length === 0 ? (
              <View style={styles.emptyDecks}>
                <ThemedText style={styles.emptyDecksText}>
                  {emptyMessage}
                </ThemedText>
                <Button
                  title={t("decks.createDeck")}
                  onPress={handleCreateDeck}
                  variant="outline"
                  size="small"
                  style={{ marginTop: 12 }}
                />
              </View>
            ) : (
              decks.map((deck) => (
                <Button
                  key={deck.id}
                  title={deck.name}
                  onPress={() => handleDeckSelect(deck.id)}
                  variant="ghost"
                  size="medium"
                  style={styles.deckButton}
                />
              ))
            )}
          </ScrollView>
        </View>
      </RNHostView>
    </BottomSheet>
  );
});

const styles = StyleSheet.create({
  sheetContainer: {
    overflow: "hidden",
  },
  sheetScroll: {
    flex: 1,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  sheetContent: {
    padding: 16,
    paddingBottom: 48,
  },
  emptyDecks: {
    alignItems: "center",
    paddingVertical: 20,
  },
  emptyDecksText: {
    opacity: 0.7,
  },
  deckButton: {
    marginBottom: 8,
  },
});
