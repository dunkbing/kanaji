import {
  useRef,
  useCallback,
  useImperativeHandle,
  forwardRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";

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
  const bottomSheetRef = useRef<BottomSheetModal>(null);

  const sheetBgColor = useThemeColor({}, "sheetBackground");
  const handleColor = useThemeColor({}, "sheetHandle");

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
    bottomSheetRef.current?.present();
  }, []);

  const openForVocab = useCallback(async (vocabId: number) => {
    setDeckType("vocab");
    setSelectedVocabId(vocabId);
    setSelectedCharacter(null);
    const decks = await getAllVocabDecks();
    setVocabDecks(decks);
    bottomSheetRef.current?.present();
  }, []);

  const close = useCallback(() => {
    bottomSheetRef.current?.dismiss();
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
        bottomSheetRef.current?.dismiss();
        onAdded?.();
      } catch (error) {
        console.error("Failed to add to deck:", error);
      }
    },
    [deckType, selectedCharacter, selectedVocabId, onAdded],
  );

  const handleCreateDeck = useCallback(() => {
    bottomSheetRef.current?.dismiss();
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
    <BottomSheetModal
      ref={bottomSheetRef}
      snapPoints={["50%"]}
      enablePanDownToClose
      backgroundStyle={{ backgroundColor: sheetBgColor }}
      handleIndicatorStyle={{ backgroundColor: handleColor }}
      backdropComponent={(props: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop
          {...props}
          appearsOnIndex={0}
          disappearsOnIndex={-1}
          opacity={0.5}
          pressBehavior="close"
        />
      )}
    >
      <View style={styles.sheetHeader}>
        <ThemedText style={styles.sheetTitle}>
          {t("kanji.addToDeck")}
        </ThemedText>
      </View>
      <BottomSheetScrollView contentContainerStyle={styles.sheetContent}>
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
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

const styles = StyleSheet.create({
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
