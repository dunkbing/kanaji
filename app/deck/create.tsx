import { useState, useEffect } from 'react';
import {
  StyleSheet,
  ScrollView,
  View,
  TextInput,
  TouchableOpacity,
  Text,
} from 'react-native';
import { useRouter, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { useThemeColor } from '@/hooks/use-theme-color';
import { Card, Button } from '@/components/ui';
import { KanjiThumbnail } from '@/components/kanji';
import {
  createLetterDeck,
  addLetterDeckEntry,
  getKanjiCharactersByJlptLevel,
  getHiraganaCharacters,
  getKatakanaCharacters,
} from '@/db';

type CharacterCategory = 'hiragana' | 'katakana' | 'jlpt5' | 'jlpt4' | 'jlpt3' | 'jlpt2' | 'jlpt1';

const CATEGORIES: { key: CharacterCategory; label: string }[] = [
  { key: 'hiragana', label: 'Hiragana' },
  { key: 'katakana', label: 'Katakana' },
  { key: 'jlpt5', label: 'JLPT N5' },
  { key: 'jlpt4', label: 'JLPT N4' },
  { key: 'jlpt3', label: 'JLPT N3' },
  { key: 'jlpt2', label: 'JLPT N2' },
  { key: 'jlpt1', label: 'JLPT N1' },
];

export default function CreateDeckScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const backgroundColor = useThemeColor({}, 'background');
  const tintColor = useThemeColor({}, 'tint');
  const textColor = useThemeColor({}, 'text');
  const inputBgColor = useThemeColor({ light: '#F3F4F6', dark: '#1F2937' }, 'background');
  const cardBgColor = useThemeColor({ light: '#FFFFFF', dark: '#1E1E1E' }, 'background');

  const [deckName, setDeckName] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CharacterCategory | null>(null);
  const [availableCharacters, setAvailableCharacters] = useState<string[]>([]);
  const [selectedCharacters, setSelectedCharacters] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [loadingCharacters, setLoadingCharacters] = useState(false);

  useEffect(() => {
    if (selectedCategory) {
      loadCharactersForCategory(selectedCategory);
    }
  }, [selectedCategory]);

  const loadCharactersForCategory = async (category: CharacterCategory) => {
    setLoadingCharacters(true);
    try {
      let characters: string[] = [];

      switch (category) {
        case 'hiragana':
          characters = await getHiraganaCharacters();
          break;
        case 'katakana':
          characters = await getKatakanaCharacters();
          break;
        case 'jlpt5':
          characters = await getKanjiCharactersByJlptLevel(5);
          break;
        case 'jlpt4':
          characters = await getKanjiCharactersByJlptLevel(4);
          break;
        case 'jlpt3':
          characters = await getKanjiCharactersByJlptLevel(3);
          break;
        case 'jlpt2':
          characters = await getKanjiCharactersByJlptLevel(2);
          break;
        case 'jlpt1':
          characters = await getKanjiCharactersByJlptLevel(1);
          break;
      }

      setAvailableCharacters(characters);
    } catch (error) {
      console.error('Failed to load characters:', error);
      setAvailableCharacters([]);
    } finally {
      setLoadingCharacters(false);
    }
  };

  const handleToggleCharacter = (character: string) => {
    const newSelected = new Set(selectedCharacters);
    if (newSelected.has(character)) {
      newSelected.delete(character);
    } else {
      newSelected.add(character);
    }
    setSelectedCharacters(newSelected);
  };

  const handleSelectAll = () => {
    setSelectedCharacters(new Set(availableCharacters));
  };

  const handleDeselectAll = () => {
    setSelectedCharacters(new Set());
  };

  const handleCreate = async () => {
    if (!deckName.trim()) return;

    setSaving(true);
    try {
      // Create the deck
      const deckId = await createLetterDeck(deckName.trim());

      // Add selected characters to the deck
      for (const character of selectedCharacters) {
        await addLetterDeckEntry(deckId, character);
      }

      // Navigate to the new deck
      router.replace(`/deck/${deckId}`);
    } catch (error) {
      console.error('Failed to create deck:', error);
    } finally {
      setSaving(false);
    }
  };

  const canCreate = deckName.trim().length > 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: t('decks.createDeck'),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor }]}
        contentContainerStyle={styles.content}
      >
        {/* Deck Name */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            {t('decks.deckName')}
          </ThemedText>
          <TextInput
            style={[styles.input, { backgroundColor: inputBgColor, color: textColor }]}
            value={deckName}
            onChangeText={setDeckName}
            placeholder={t('decks.deckName')}
            placeholderTextColor="#9CA3AF"
            autoFocus
          />
        </View>

        {/* Category Selection */}
        <View style={styles.section}>
          <ThemedText type="subtitle" style={styles.sectionTitle}>
            Select Character Category
          </ThemedText>
          <View style={styles.categoryGrid}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat.key}
                style={[
                  styles.categoryCard,
                  { backgroundColor: cardBgColor },
                  selectedCategory === cat.key && { borderColor: tintColor, borderWidth: 2 },
                ]}
                onPress={() => setSelectedCategory(cat.key)}
              >
                <ThemedText style={styles.categoryLabel}>{cat.label}</ThemedText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Character Selection */}
        {selectedCategory && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText type="subtitle">
                Select Characters ({selectedCharacters.size} selected)
              </ThemedText>
              <View style={styles.selectionButtons}>
                <TouchableOpacity onPress={handleSelectAll} style={styles.selectionButton}>
                  <ThemedText style={{ color: tintColor, fontSize: 12 }}>All</ThemedText>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleDeselectAll} style={styles.selectionButton}>
                  <ThemedText style={{ color: tintColor, fontSize: 12 }}>None</ThemedText>
                </TouchableOpacity>
              </View>
            </View>

            {loadingCharacters ? (
              <Card variant="outlined">
                <ThemedText style={styles.emptyText}>{t('common.loading')}</ThemedText>
              </Card>
            ) : availableCharacters.length === 0 ? (
              <Card variant="outlined">
                <ThemedText style={styles.emptyText}>
                  No characters found for this category
                </ThemedText>
              </Card>
            ) : (
              <View style={styles.charactersGrid}>
                {availableCharacters.slice(0, 100).map((character) => (
                  <TouchableOpacity
                    key={character}
                    style={[
                      styles.characterItem,
                      selectedCharacters.has(character) && styles.selectedCharacter,
                    ]}
                    onPress={() => handleToggleCharacter(character)}
                  >
                    <KanjiThumbnail
                      character={character}
                      size={50}
                      isSelected={selectedCharacters.has(character)}
                    />
                    {selectedCharacters.has(character) && (
                      <View style={[styles.checkmark, { backgroundColor: tintColor }]}>
                        <Text style={styles.checkmarkText}>✓</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
                {availableCharacters.length > 100 && (
                  <ThemedText style={styles.moreText}>
                    +{availableCharacters.length - 100} more
                  </ThemedText>
                )}
              </View>
            )}
          </View>
        )}

        {/* Create Button */}
        <Button
          title={t('decks.createDeck')}
          onPress={handleCreate}
          variant="primary"
          size="large"
          loading={saving}
          disabled={!canCreate}
          style={styles.createButton}
        />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  selectionButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  selectionButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  input: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryCard: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  categoryLabel: {
    fontSize: 14,
  },
  emptyText: {
    textAlign: 'center',
    opacity: 0.7,
  },
  charactersGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  characterItem: {
    position: 'relative',
  },
  selectedCharacter: {
    opacity: 1,
  },
  checkmark: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkmarkText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  moreText: {
    width: '100%',
    textAlign: 'center',
    opacity: 0.7,
    marginTop: 8,
  },
  createButton: {
    marginTop: 16,
  },
});
