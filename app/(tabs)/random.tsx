import React, { useState, useEffect, useCallback, useRef } from "react";
import { StyleSheet, View, ActivityIndicator } from "react-native";
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ThemedText } from "@/components/themed-text";
import { AdBanner } from "@/components/ad-banner";
import {
  VocabPager,
  VocabDiscoveryCard,
  VocabActionBar,
} from "@/components/vocab";
import {
  Button,
  DeckPickerBottomSheet,
  type DeckPickerBottomSheetRef,
} from "@/components/ui";
import { useThemeColor } from "@/hooks/use-theme-color";
import {
  getRandomVocab,
  getVocabSentences,
  type VocabWord,
  type VocabSentence,
} from "@/db";

const INITIAL_LOAD_COUNT = 10;
const LOAD_MORE_COUNT = 5;

interface DiscoverWord {
  vocab: VocabWord;
  sentence?: VocabSentence;
}

export default function DiscoverScreen() {
  const { t } = useTranslation();
  const deckPickerRef = useRef<DeckPickerBottomSheetRef>(null);

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");

  const [words, setWords] = useState<DiscoverWord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Track loaded vocab IDs to avoid duplicates
  const loadedIdsRef = useRef<Set<number>>(new Set());

  // Load initial words
  const loadInitialWords = useCallback(async () => {
    setLoading(true);
    try {
      const vocabList = await getRandomVocab(INITIAL_LOAD_COUNT);

      // Load sentences for first few words
      const wordsWithSentences: DiscoverWord[] = await Promise.all(
        vocabList.map(async (vocab, index) => {
          loadedIdsRef.current.add(vocab.id);
          // Only load sentence for first 3 words initially
          if (index < 3) {
            const sentences = await getVocabSentences(vocab.id, 1);
            return { vocab, sentence: sentences[0] };
          }
          return { vocab };
        }),
      );

      setWords(wordsWithSentences);
    } catch (error) {
      console.error("Failed to load vocab:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load more words when approaching end
  const loadMoreWords = useCallback(async () => {
    if (loadingMore) return;

    setLoadingMore(true);
    try {
      // Get random vocab excluding already loaded ones
      const vocabList = await getRandomVocab(LOAD_MORE_COUNT * 2);
      const newVocab = vocabList.filter((v) => !loadedIdsRef.current.has(v.id));
      const toAdd = newVocab.slice(0, LOAD_MORE_COUNT);

      if (toAdd.length === 0) {
        // Reset and allow duplicates if we've exhausted unique words
        loadedIdsRef.current.clear();
        const moreVocab = await getRandomVocab(LOAD_MORE_COUNT);
        toAdd.push(...moreVocab);
      }

      const wordsWithSentences: DiscoverWord[] = await Promise.all(
        toAdd.map(async (vocab) => {
          loadedIdsRef.current.add(vocab.id);
          const sentences = await getVocabSentences(vocab.id, 1);
          return { vocab, sentence: sentences[0] };
        }),
      );

      setWords((prev) => [...prev, ...wordsWithSentences]);
    } catch (error) {
      console.error("Failed to load more vocab:", error);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore]);

  // Load sentence for current word if not loaded
  const loadSentenceForIndex = useCallback(async (index: number) => {
    setWords((prev) => {
      const word = prev[index];
      if (!word || word.sentence) return prev;

      // Load sentence asynchronously
      getVocabSentences(word.vocab.id, 1).then((sentences) => {
        if (sentences.length > 0) {
          setWords((current) => {
            const updated = [...current];
            if (updated[index]) {
              updated[index] = { ...updated[index], sentence: sentences[0] };
            }
            return updated;
          });
        }
      });

      return prev;
    });
  }, []);

  // Handle index change
  const handleIndexChange = useCallback(
    (newIndex: number) => {
      setCurrentIndex(newIndex);
      // Preload sentence for current and next word
      loadSentenceForIndex(newIndex);
      loadSentenceForIndex(newIndex + 1);
    },
    [loadSentenceForIndex],
  );

  // Open deck picker
  const handleAddToDeck = useCallback((vocabId: number) => {
    deckPickerRef.current?.openForVocab(vocabId);
  }, []);

  useEffect(() => {
    loadInitialWords();
  }, [loadInitialWords]);

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator size="large" color={tintColor} />
        <ThemedText style={styles.loadingText}>
          {t("common.loading")}
        </ThemedText>
      </View>
    );
  }

  if (words.length === 0) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ThemedText style={styles.emptyText}>
          {t("search.noResults")}
        </ThemedText>
        <Button
          title={t("common.retry")}
          onPress={loadInitialWords}
          variant="outline"
          size="medium"
          style={{ marginTop: 16 }}
        />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.container, { backgroundColor }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <VocabPager
        data={words}
        currentIndex={currentIndex}
        onIndexChange={handleIndexChange}
        onEndReached={loadMoreWords}
        keyExtractor={(item) => `vocab-${item.vocab.id}`}
        renderItem={(item) => (
          <VocabDiscoveryCard
            vocab={item.vocab}
            sentence={item.sentence}
            actionBar={
              <VocabActionBar
                vocab={item.vocab}
                onAddToDeck={() => handleAddToDeck(item.vocab.id)}
              />
            }
          />
        )}
      />

      <AdBanner style={styles.adBanner} />

      <DeckPickerBottomSheet ref={deckPickerRef} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    opacity: 0.7,
  },
  emptyText: {
    fontSize: 16,
    opacity: 0.7,
  },
  adBanner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
  },
});
