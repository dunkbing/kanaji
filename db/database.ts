import * as SQLite from "expo-sqlite";
import { File, Paths } from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { USER_DATA_SCHEMA } from "./schema";
import { DEMO_MODE } from "@/lib/demo";

// Increment this when database schema changes to force reimport
const DB_SCHEMA_VERSION = 7; // v7: Added hanviet column to kanji_data
const DB_VERSION_KEY = "app_data_db_schema_version";
const HAS_SEEDED_DECKS_KEY = "has_seeded_decks";

// Database singletons
let userDb: SQLite.SQLiteDatabase | null = null;
let appDataDb: SQLite.SQLiteDatabase | null = null;

// App data database name
const APP_DATA_DB_NAME = "kanaji_data.db";
// Demo mode (dev only) uses its own DB so store captures never touch real data
const USER_DATA_DB_NAME = DEMO_MODE ? "kanaji_demo.db" : "kanaji_user.db";

// Basic hiragana characters
export const BASIC_HIRAGANA = [
  "あ",
  "い",
  "う",
  "え",
  "お",
  "か",
  "き",
  "く",
  "け",
  "こ",
  "さ",
  "し",
  "す",
  "せ",
  "そ",
  "た",
  "ち",
  "つ",
  "て",
  "と",
  "な",
  "に",
  "ぬ",
  "ね",
  "の",
  "は",
  "ひ",
  "ふ",
  "へ",
  "ほ",
  "ま",
  "み",
  "む",
  "め",
  "も",
  "や",
  "ゆ",
  "よ",
  "ら",
  "り",
  "る",
  "れ",
  "ろ",
  "わ",
  "を",
  "ん",
];

// Basic katakana characters
export const BASIC_KATAKANA = [
  "ア",
  "イ",
  "ウ",
  "エ",
  "オ",
  "カ",
  "キ",
  "ク",
  "ケ",
  "コ",
  "サ",
  "シ",
  "ス",
  "セ",
  "ソ",
  "タ",
  "チ",
  "ツ",
  "テ",
  "ト",
  "ナ",
  "ニ",
  "ヌ",
  "ネ",
  "ノ",
  "ハ",
  "ヒ",
  "フ",
  "ヘ",
  "ホ",
  "マ",
  "ミ",
  "ム",
  "メ",
  "モ",
  "ヤ",
  "ユ",
  "ヨ",
  "ラ",
  "リ",
  "ル",
  "レ",
  "ロ",
  "ワ",
  "ヲ",
  "ン",
];

// Minna no Nihongo kanji by lesson (1-50)
// Source: https://www.vnjpclub.com/minna-no-nihongo/
// TODO: Fill in remaining lessons with actual kanji data
export const MINNA_KANJI: Record<number, string[]> = {
  1: ["日", "月", "火", "水", "木", "金", "土", "山", "川", "田"],
  2: [
    "一",
    "二",
    "三",
    "四",
    "五",
    "六",
    "七",
    "八",
    "九",
    "十",
    "百",
    "千",
    "万",
    "円",
  ],
  3: ["学", "生", "先", "会", "社", "員", "医", "者", "本", "中", "国", "人"],
  4: [
    "今",
    "朝",
    "昼",
    "晩",
    "時",
    "分",
    "半",
    "午",
    "前",
    "後",
    "休",
    "毎",
    "何",
  ],
  5: ["行", "来", "校", "週", "去", "年", "駅", "電", "車", "自", "転"],
  6: ["高", "安", "大", "小", "新", "古", "青", "白", "赤", "黒"],
  7: [
    "上",
    "下",
    "父",
    "母",
    "子",
    "手",
    "好",
    "主",
    "肉",
    "魚",
    "食",
    "飲",
    "物",
  ],
  8: ["近", "間", "右", "左", "外", "男", "女", "犬"],
  9: ["書", "聞", "読", "見", "話", "買", "起", "帰", "友", "達"],
  10: ["茶", "酒", "写", "真", "紙", "映", "画", "店", "英", "語"],
  11: ["送", "切", "貸", "借", "旅", "教", "習", "勉", "強", "花"],
  12: ["歩", "持", "立", "止", "雨", "入", "出", "売", "使", "作"],
  13: ["明", "暗", "広", "多", "少", "長", "短", "悪", "重", "軽", "早"],
  14: ["便", "利", "元", "気", "親", "有", "名", "地", "鉄", "仕", "事"],
  15: ["東", "西", "南", "北", "京", "夜", "料", "理", "口", "目", "足", "曜"],
  16: ["降", "思", "寝", "終", "言", "知", "動", "同", "漢", "字", "方"],
  17: ["図", "館", "銀", "町", "住", "度", "服", "着", "音", "楽", "待"],
  18: ["春", "夏", "秋", "冬", "道", "堂", "建", "病", "院", "体", "運", "乗"],
  19: ["家", "内", "族", "兄", "弟", "奥", "姉", "妹", "海", "計"],
  20: ["部", "屋", "室", "窓", "開", "閉", "歌", "意", "味", "天", "考"],
  24: ["試", "験", "問", "題", "答", "耳", "用", "始", "集", "研", "究", "台"],
  25: ["飯", "場", "正", "世", "界", "急", "特", "県", "低", "弱", "不"],
  26: ["議", "駐", "帽", "横", "市", "役", "所", "拾", "捨", "遅", "遠", "歳"],
  27: ["声", "具", "鳥", "夢", "波", "末", "座", "走", "登", "修", "願", "階"],
  28: ["形", "品", "力", "熱", "心", "経", "景", "色", "眠", "説", "選", "通"],
  29: [
    "番",
    "号",
    "袋",
    "忘",
    "落",
    "汚",
    "洗",
    "付",
    "覚",
    "取",
    "調",
    "辺",
    "側",
  ],
  30: [
    "皿",
    "隅",
    "机",
    "引",
    "箱",
    "置",
    "片",
    "復",
    "予",
    "約",
    "並",
    "連",
    "絡",
  ],
  31: ["園", "飛", "機", "将", "神", "定", "顔", "受", "決"],
  32: [
    "星",
    "雪",
    "空",
    "夕",
    "済",
    "合",
    "込",
    "冷",
    "練",
    "勝",
    "続",
    "遊",
    "最",
    "際",
  ],
  33: ["席", "荷", "危", "険", "禁", "触", "投", "吸", "伝", "曲", "戻"],
  34: ["組", "歯", "菓", "甘", "苦", "磨", "浴", "踊", "質", "回", "次"],
  35: [
    "葉",
    "橋",
    "向",
    "島",
    "港",
    "活",
    "湯",
    "昔",
    "涼",
    "結",
    "婚",
    "変",
    "換",
    "押",
  ],
  36: ["野", "菜", "船", "記", "泳", "初", "別", "渡", "過", "違", "慣", "必"],
  37: ["絵", "寺", "池", "石", "油", "原", "輸", "呼", "頼", "注", "招"],
  38: ["卵", "村", "岸", "工", "製", "冊", "無", "難", "速", "育", "負", "散"],
  39: ["震", "交", "代", "複", "雑", "狭", "恥", "困", "死", "倒", "勢", "途"],
  40: ["靴", "都", "返", "表", "発", "確", "残", "数", "若", "配", "以"],
  41: ["祝", "舞", "産", "祖", "娘", "息", "文", "法", "宿", "直", "替", "珍"],
  42: ["政", "治", "化", "律", "両", "緑", "欲", "要", "包", "沸", "払", "全"],
  43: ["米", "辞", "符", "暑", "寒", "暖", "咲", "消", "増", "迎", "枚"],
  44: [
    "頭",
    "髪",
    "薬",
    "洋",
    "痛",
    "厚",
    "薄",
    "太",
    "静",
    "泣",
    "笑",
    "割",
    "倍",
  ],
  45: ["点", "皆", "資", "給", "賃", "値", "段", "風", "念", "働"],
  46: ["彼", "因", "係", "卒", "業", "相", "談", "乾", "届", "焼"],
  47: [
    "祭",
    "科",
    "庭",
    "報",
    "実",
    "誌",
    "億",
    "務",
    "怖",
    "吹",
    "失",
    "敗",
    "亡",
  ],
  48: ["徒", "君", "牛", "乳", "柔", "準", "備", "営", "忙", "留", "由"],
  49: ["存", "様", "妻", "首", "疲", "勤", "泊", "張", "越", "格", "礼"],
  50: ["宅", "私", "然", "式", "参", "伺", "申", "拝", "案", "到", "優"],
};

// Initialize app data database (read-only, bundled with app)
export const initAppDataDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (appDataDb) {
    return appDataDb;
  }

  const dbFile = new File(Paths.document, "SQLite", APP_DATA_DB_NAME);

  // Check if we need to reimport the database based on schema version
  const storedVersion = await AsyncStorage.getItem(DB_VERSION_KEY);
  const storedVersionNum = storedVersion ? parseInt(storedVersion, 10) : 0;

  if (storedVersionNum < DB_SCHEMA_VERSION && dbFile.exists) {
    console.log(
      `[database] Schema version changed: ${storedVersionNum} -> ${DB_SCHEMA_VERSION}, reimporting database...`,
    );
    dbFile.delete();
  }

  // Import the database from assets (only imports if file doesn't exist)
  await SQLite.importDatabaseFromAssetAsync(APP_DATA_DB_NAME, {
    assetId: require("../assets/kanaji_data.db"),
  });

  // Store the current schema version
  await AsyncStorage.setItem(DB_VERSION_KEY, String(DB_SCHEMA_VERSION));

  // Open the database
  appDataDb = await SQLite.openDatabaseAsync(APP_DATA_DB_NAME);

  return appDataDb;
};

// Initialize user database
export const initUserDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (userDb) {
    return userDb;
  }

  userDb = await SQLite.openDatabaseAsync(USER_DATA_DB_NAME);

  // Enable foreign keys
  await userDb.execAsync("PRAGMA foreign_keys = ON;");

  // Create tables
  await userDb.execAsync(USER_DATA_SCHEMA);

  return userDb;
};

// Seed default decks with characters (call after both DBs are initialized)
export const seedDefaultDecks = async (): Promise<void> => {
  const hasSeeded = await AsyncStorage.getItem(HAS_SEEDED_DECKS_KEY);
  if (hasSeeded === "true") {
    return;
  }

  const userDb = await getUserDatabase();

  const existingDecks = await userDb.getAllAsync<{ count: number }>(
    "SELECT COUNT(*) as count FROM letter_deck",
  );

  if (existingDecks[0]?.count > 0) {
    await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

    const decksWithEntries = await userDb.getAllAsync<{
      id: number;
      name: string;
      entry_count: number;
    }>(
      `SELECT ld.id, ld.name, COUNT(lde.character) as entry_count
       FROM letter_deck ld
       LEFT JOIN letter_deck_entry lde ON ld.id = lde.deck_id
       GROUP BY ld.id`,
    );

    for (const deck of decksWithEntries) {
      if (deck.entry_count === 0) {
        await populateDeck(deck.id, deck.name);
      }
    }
    return;
  }

  const defaultDecks = [{ name: "JLPT N5", position: 0 }];

  for (const deck of defaultDecks) {
    const result = await userDb.runAsync(
      "INSERT INTO letter_deck (name, position) VALUES (?, ?)",
      [deck.name, deck.position],
    );
    const deckId = result.lastInsertRowId;
    await populateDeck(deckId, deck.name);
  }

  // Mark as seeded so we don't recreate if user deletes all decks
  await AsyncStorage.setItem(HAS_SEEDED_DECKS_KEY, "true");

  console.log("[database] Default decks created and populated");
};

// Populate a deck with characters based on its name
const populateDeck = async (
  deckId: number,
  deckName: string,
): Promise<void> => {
  const [userDb, appDb] = await Promise.all([
    getUserDatabase(),
    getAppDataDatabase(),
  ]);
  let characters: string[] = [];

  if (deckName === "Hiragana") {
    // Try to get from DB first, fallback to hardcoded
    const dbChars = await appDb.getAllAsync<{ character: string }>(
      `SELECT DISTINCT character FROM character_stroke
       WHERE unicode(character) >= 12352 AND unicode(character) <= 12447
       ORDER BY character`,
    );
    characters =
      dbChars.length > 0 ? dbChars.map((r) => r.character) : BASIC_HIRAGANA;
  } else if (deckName === "Katakana") {
    const dbChars = await appDb.getAllAsync<{ character: string }>(
      `SELECT DISTINCT character FROM character_stroke
       WHERE unicode(character) >= 12448 AND unicode(character) <= 12543
       ORDER BY character`,
    );
    characters =
      dbChars.length > 0 ? dbChars.map((r) => r.character) : BASIC_KATAKANA;
  } else if (deckName.startsWith("JLPT N")) {
    const level = parseInt(deckName.replace("JLPT N", ""), 10);
    if (!isNaN(level)) {
      // JLPT classifications are stored as 'n1', 'n2', etc. (not 'jlpt_n1')
      const dbChars = await appDb.getAllAsync<{ kanji: string }>(
        `SELECT DISTINCT kanji FROM kanji_classification WHERE class = ?`,
        [`n${level}`],
      );
      characters = dbChars.map((r) => r.kanji);
      console.log(
        `[database] Found ${characters.length} kanji for JLPT N${level}`,
      );
    }
  }

  console.log(
    `[database] Populating deck "${deckName}" with ${characters.length} characters`,
  );

  // Add characters to deck
  for (let i = 0; i < characters.length; i++) {
    await userDb.runAsync(
      "INSERT OR IGNORE INTO letter_deck_entry (deck_id, character, position) VALUES (?, ?, ?)",
      [deckId, characters[i], i],
    );
  }
};

// Get user database instance
export const getUserDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!userDb) {
    return initUserDatabase();
  }
  return userDb;
};

// Get app data database instance
export const getAppDataDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!appDataDb) {
    return initAppDataDatabase();
  }
  return appDataDb;
};

// Close databases
export const closeDatabase = async (): Promise<void> => {
  if (userDb) {
    await userDb.closeAsync();
    userDb = null;
  }
  if (appDataDb) {
    await appDataDb.closeAsync();
    appDataDb = null;
  }
};

// Transaction helper
export const withTransaction = async <T>(
  fn: (db: SQLite.SQLiteDatabase) => Promise<T>,
): Promise<T> => {
  const db = await getUserDatabase();
  await db.execAsync("BEGIN TRANSACTION");
  try {
    const result = await fn(db);
    await db.execAsync("COMMIT");
    return result;
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
};
