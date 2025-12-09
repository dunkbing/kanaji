# Kanaji - Japanese Learning App

## Project Overview

Kanaji is a React Native/Expo app for learning Japanese characters (hiragana, katakana, kanji) with writing practice and spaced repetition. Ported from kanaji-kt (Kotlin Multiplatform).

## Tech Stack

- **Framework**: React Native with Expo (SDK 52)
- **Router**: Expo Router (file-based routing)
- **Database**: expo-sqlite with bundled app data + user data
- **State**: Zustand
- **i18n**: i18next (English, Japanese, Vietnamese)
- **Gestures**: react-native-gesture-handler + react-native-reanimated
- **SVG**: react-native-svg for kanji stroke rendering

## Project Structure

```
kanaji/
├── app/                    # Expo Router screens
│   ├── (tabs)/            # Tab navigation (home, search, settings)
│   ├── deck/              # Deck management screens
│   ├── practice/          # Writing & reading practice
│   └── kanji/             # Kanji detail screens
├── assets/
│   └── kanaji_data.db     # Bundled SQLite database with kanji data
├── components/
│   ├── kanji/             # StrokeCanvas, KanjiDisplay, AnimatedStrokeDisplay
│   ├── ui/                # Button, Card, ProgressBar, etc.
│   └── themed-text.tsx    # Theme-aware text component
├── db/
│   ├── database.ts        # Database initialization
│   ├── schema.ts          # User data schema
│   └── repositories/      # Data access layer
│       ├── kanjiRepository.ts   # Kanji/character queries
│       ├── deckRepository.ts    # User deck management
│       └── srsRepository.ts     # Spaced repetition data
├── hooks/                 # Custom React hooks
├── i18n/                  # Translations (en, ja, vi)
├── lib/
│   ├── fsrs.ts           # FSRS spaced repetition algorithm
│   ├── strokeEvaluation.ts # Stroke correctness evaluation
│   └── svgPath.ts        # SVG path utilities
├── store/                 # Zustand store
└── types/                 # TypeScript types
```

## Key Commands

```bash
# Install dependencies
bun install

# Start development server
bun start

# Run on iOS simulator
bun ios

# Run on Android emulator
bun android

# Type check
bun run tsc --noEmit

# Lint
bun run lint
```

## Database Architecture

### Two Databases

1. **App Data Database** (`kanaji_data.db`): Bundled read-only database with:
   - `kanji_data`: Basic kanji information
   - `kanji_reading`: On/kun readings
   - `kanji_meaning`: English/Vietnamese meanings
   - `kanji_classification`: JLPT levels, grades
   - `character_stroke`: SVG stroke paths for all characters

2. **User Database** (`kanaji_user.db`): User-specific data:
   - `letter_deck`: Custom character decks
   - `letter_deck_entry`: Characters in decks
   - `srs_card`: Spaced repetition card state

### Database Initialization

```typescript
// In app/_layout.tsx
await Promise.all([
  initUserDatabase(),
  initAppDataDatabase(),
]);
```

The app data database is loaded using:
```typescript
await SQLite.importDatabaseFromAssetAsync(
  'kanaji_data.db',
  { assetId: require('../assets/kanaji_data.db') }
);
```

## Kanji Stroke System

### Stroke Data Format

Strokes are stored as SVG path strings in `character_stroke` table. The viewbox is 109x109 (standard kanji size).

### StrokeCanvas Component

The `StrokeCanvas` component handles:
- Touch gesture recognition via `Gesture.Pan()`
- Coordinate transformation to kanji viewbox
- Stroke evaluation against reference paths
- Visual feedback (green = correct, red = incorrect)

Key ref methods:
```typescript
interface StrokeCanvasRef {
  clear: () => void;
  addCompletedStroke: (color: string, temporary?: boolean) => void;
}
```

### Stroke Evaluation

`evaluateStroke()` in `lib/strokeEvaluation.ts` compares user strokes against reference:
- Direction matching
- Start/end point proximity
- Overall shape similarity

## Important Patterns

### Gesture Handling

Use `scheduleOnRN` when calling JS functions from gesture worklets (React 19+ / react-native-worklets):
```typescript
const panGesture = Gesture.Pan()
  .onStart((event) => {
    'worklet';
    scheduleOnRN(handleStart, event.x, event.y);
  })
  .onUpdate((event) => {
    'worklet';
    scheduleOnRN(handleUpdate, event.x, event.y);
  })
  .onEnd(() => {
    'worklet';
    scheduleOnRN(handleEnd);
  });
```

### Theme Colors

Use the `useThemeColor` hook for theme-aware colors:
```typescript
const backgroundColor = useThemeColor({}, 'background');
const tintColor = useThemeColor({}, 'tint');
```

### Translations

Use i18next for translations:
```typescript
const { t } = useTranslation();
// Usage: t('practice.strokeOrder')
```

Translation files are in `i18n/locales/{en,ja,vi}.json`.

## Common Issues & Solutions

### "Tried to modify key of an object which has been converted to a serializable"

This Reanimated warning occurs when modifying refs inside gesture worklets. Solution: Only modify refs from JS thread callbacks via `runOnJS`.

### Database asset not found

Ensure:
1. File is named `.db` (not `.sqlite`)
2. `metro.config.js` includes `db` in asset extensions
3. Using `require()` with correct relative path

### Strokes not persisting

The `StrokeCanvas` uses refs (`currentPathRef`, `currentPointsRef`) that are only modified from JS callbacks. The parent must call `addCompletedStroke()` after stroke evaluation.

## Feature Implementation Notes

### Writing Practice Flow

1. Load character strokes from `character_stroke` table
2. User draws stroke → `onStrokeComplete` callback with points
3. Evaluate stroke against reference using `evaluateStroke()`
4. Call `canvasRef.current?.addCompletedStroke(color, temporary)`
5. Advance to next stroke or show completion

### Animated Stroke Display

The `AnimatedStrokeDisplay` component parses SVG paths and progressively reveals points to create a drawing animation. It handles:
- M, L, H, V commands directly
- C (cubic bezier) and Q (quadratic bezier) by sampling points
- Shows brush tip indicator during animation

### Deck Creation

Users can create custom decks from:
- Hiragana (Unicode range 12352-12447)
- Katakana (Unicode range 12448-12543)
- JLPT N5-N1 kanji (from `kanji_classification` table, stored as 'n1', 'n2', 'n3', 'n4', 'n5')

## Environment

- Bun
- iOS Simulator or Android Emulator
- Expo Go app for physical device testing
