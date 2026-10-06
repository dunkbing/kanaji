# Kanaji - Japanese Learning App

## Project Overview

Kanaji is a React Native/Expo app for learning Japanese characters (hiragana, katakana, kanji) with writing practice and spaced repetition. Ported from kanaji-kt (Kotlin Multiplatform).

## After Finishing a Task

- If the task added, changed or removed a user-facing feature, update `MARKETING.md` (features, flows, video/screenshot lists if worth showing, changelog line).
- Commit the work with a one-line message. No co-author line.

## Tech Stack

- **Framework**: React Native with Expo (SDK 54)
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
│   ├── (tabs)/            # Tab navigation (home, practice, search, radical)
│   │   ├── index.tsx      # Home screen with stats
│   │   ├── practice.tsx   # Deck selection for practice
│   │   ├── search.tsx     # Kanji search
│   │   └── radical.tsx    # Radicals list by stroke count
│   ├── deck/              # Deck management screens
│   ├── practice/          # Writing & reading practice
│   ├── kanji/             # Kanji detail screens
│   ├── radical/           # Radical detail screens
│   └── settings.tsx       # Settings modal screen
├── assets/
│   └── kanaji_data.db     # Bundled SQLite database with kanji data, use sqlite3 command to explore (read only)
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

## Code Style

- **Never use `any` type** - Always use proper TypeScript types. Use `unknown` if the type is truly unknown, then narrow it with type guards.
- Use kebab-case for file name.
- Always use `bun` instead of node/npm. use `bunx` instead of npx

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

Translation files are in `i18n/locales/{en,ja,vi}.ts`.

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

## Implemented Features

### Spaced Repetition System (FSRS)

The app uses FSRS-5 (Free Spaced Repetition Scheduler) algorithm for optimal learning.

**Practice Types**: Writing (0) and Reading (1) are tracked separately per item.

**Card States**: New, Learning, Review, Relearning

**Rating Behavior**:

| Card State | Again | Hard | Good | Easy |
|------------|-------|------|------|------|
| New | → Learning | → Learning | → Review | → Review |
| Learning | → Learning | → Learning | → Review | → Review |
| Review | → Relearning | → Review | → Review | → Review |
| Relearning | → Relearning | → Relearning | → Review | → Review |

**SRS Status Colors** (in header during practice):
- Blue = New (not yet practiced in session)
- Orange = Learning/Relearning (needs more practice)
- Green = Mastered/Review (graduated)

**Session Flow**:
1. Practice all items in the session
2. Items rated Again/Hard stay in "learning" and are added to repeat queue
3. Items rated Good/Easy graduate to "review" (green) immediately
4. Session continues until ALL items are green (no waiting for intervals)
5. Items needing repeat show immediately (no timer delay within session)
6. Summary only shows when all items have graduated to review status

**Key Implementation Details**:
- `sessionItemStatuses`: Map tracking each unique item's current status
- `repeatQueue`: Queue of items needing repeat (shown immediately, not by due time)
- Session results update existing entries (not duplicated) to show final status
- FSRS intervals are saved to DB for future session scheduling, but within a session items repeat immediately

Key files:
- `lib/fsrs.ts` - FSRS algorithm implementation
- `db/repositories/srsRepository.ts` - Database operations for SRS cards
- `components/ui/SrsRatingButtons.tsx` - Rating button UI component
- `app/practice/character/writing.tsx` - Character writing practice
- `app/practice/vocab/writing.tsx` - Vocabulary writing practice

### Practice Flow

1. **Deck Selection** (`app/(tabs)/practice.tsx`): Shows all user decks
2. **Group Selection** (`app/practice/deck/[id].tsx`):
   - Characters split into groups of 6
   - Each character shows SRS status border color
   - Toggle between Writing/Reading practice
   - SRS legend explains color meanings
3. **Writing Practice** (`app/practice/writing.tsx`):
   - Draw strokes on canvas
   - Auto-correct for almost-correct strokes
   - Hints after consecutive mistakes
   - SRS rating buttons after completion
   - "Again" rated characters repeat at end of session
4. **Reading Practice** (`app/practice/reading.tsx`):
   - Multiple choice reading quiz
   - 4 options generated from character readings
   - SRS rating buttons after answer
   - "Again" rated characters repeat at end of session

### Statistics (`app/(tabs)/stats.tsx`)

Real data from database:
- Today/Week/Month review counts
- Review streak tracking
- Accuracy percentage (last 30 days)
- Learning progress (Mastered/Learning/New counts)
- Weekly activity chart

### Deck Management

- Create custom decks with characters from:
  - Hiragana (Unicode range 12352-12447)
  - Katakana (Unicode range 12448-12543)
  - JLPT N5-N1 kanji
  - Grade 1-6 kanji
- Edit/delete decks
- Add/remove characters

## Feature Implementation Notes

### Writing Practice Flow

1. Load character strokes from `character_stroke` table
2. User draws stroke → `onStrokeComplete` callback with points
3. Evaluate stroke against reference using `evaluateStroke()`
4. Call `canvasRef.current?.addCompletedStroke(color, temporary)`
5. Advance to next stroke or show completion
6. After all strokes complete, show SRS rating buttons
7. Rating updates FSRS card in database and adds to review history
8. "Again" rated characters added to repeat queue for end of session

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

### SRS Status Updates

The deck practice screen uses `useFocusEffect` to reload SRS status when returning from practice, ensuring character border colors reflect the latest state.

## Environment

- Bun
- iOS Simulator or Android Emulator
- Expo Go app for physical device testing
