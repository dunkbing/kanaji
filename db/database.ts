import * as SQLite from "expo-sqlite";
import { File, Paths } from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { USER_DATA_SCHEMA, migrateUserSchema } from "./schema";
import { DEMO_MODE } from "@/lib/demo";

// Increment this when database schema changes to force reimport
const DB_SCHEMA_VERSION = 16; // v16: 12 JLPT deck words remapped to the right JMdict entry (コップ, これ, なる)
// v13: radical_l10n, vocab entry_id indexes (JLPT drill query 17 s -> ms)
const DB_VERSION_KEY = "app_data_db_schema_version";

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

// Genki: An Integrated Course in Elementary Japanese, 3rd edition (The Japan Times, 2020).
// Kanji by lesson; Genki I covers lessons 3-12 (145 kanji), Genki II lessons 13-23
// (172 kanji), 317 in total.
// Source: Genki Study Resources (3rd edition), "Kanji Vocabulary" exercise index,
//   https://github.com/SethClydesdale/genki-study-resources/blob/master/resources/javascript/exercises/3rd-ed.js
// Cross-checked against https://github.com/avianju2511/genki_kanji (kanji.json, Genki I, identical),
//   https://www.kanshudo.com/collections/genki (all lessons) and UT Austin LAITS Genki kanji quizzes
//   (https://laits.utexas.edu/japanese/joshu/kanji/genki/) which settled Kanshudo's 3 typos (東 L6, 走 L15, 妹 L21).
export const GENKI_KANJI: Record<number, string[]> = {
  3: [..."一二三四五六七八九十百千万円時"],
  4: [..."日本人月火水木金土曜上下中半"],
  5: [..."山川元気天私今田女男見行食飲"],
  6: [..."東西南北口出右左分先生大学外国"],
  7: [..."京子小会社父母高校毎語文帰入"],
  8: [..."員新聞作仕事電車休言読思次何"],
  9: [..."午後前名白雨書友間家話少古知来"],
  10: [..."住正年売買町長道雪立自夜朝持"],
  11: [..."手紙好近明病院映画歌市所勉強有旅"],
  12: [..."昔々神早起牛使働連別度赤青色"],
  13: [..."物鳥料理特安飯肉悪体同着空港昼海"],
  14: [..."彼代留族親切英店去急乗当音楽医者"],
  15: [..."死意味注夏魚寺広足転借走場建地通"],
  16: [..."供世界全部始週考開屋方運動教室以"],
  17: [..."野習主歳集発表品写真字活結婚歩"],
  18: [..."目的洋服堂力授業試験貸図館終宿題"],
  19: [..."春秋冬花様不姉兄漢卒工研究質問多"],
  20: [..."皿声茶止枚両無払心笑絶対痛最続"],
  21: [..."信経台風犬重初若送幸計遅配弟妹"],
  22: [..."記銀回夕黒用末待残駅番説案内忘守"],
  23: [..."顔悲怒違変比情感調査果化横相答"],
};

// Marugoto: Japanese Language and Culture (The Japan Foundation / Sanshusha), by book.
// Source: the Japan Foundation's official cumulative "Kanji Word List" PDFs,
//   https://marugoto.jpf.go.jp/en/download/ (Starter A1 Rikai, Elementary 1-2 Competences,
//   Pre-Intermediate, Intermediate 1-2; the Intermediate 2 list numbers words 1-668).
// Each level holds the kanji that first appear in that book's headwords (examples in
// parentheses and the 々 mark are ignored). Each book's own PDF was checked to contain
// no kanji outside the cumulative list. Total: 590 kanji.
export const MARUGOTO_LEVELS = [
  {
    level: "A1",
    kanji: [
      ..."魚肉卵水食飲大小新古時分半月火木金土日言話読見聞書一二三四五六七八九十年東西南北口買円百千万行来会休本京",
    ],
  }, // 入門 Starter: 52
  {
    level: "A2-1",
    kanji: [
      ..."私父母子男女人何国外語英中好春夏秋冬今花海山川天気晴雨雪雲風空町店多少高安広道通右左赤青黒白間場所駅出待止事仕前後朝昼夜乗学校先生勉強文化音楽旅留友週回物茶酒作持願料理味色野菜入社支張港発到着午自電車送使借体頭目耳手足上下毎末元起歩走泳祝誕結婚絵写真計去家思",
    ],
  }, // 初級1 Elementary 1: 129
  {
    level: "A2-2",
    kanji: [
      ..."己紹介名意屋近住働番兄姉弟妹族長短低歌客注洋和牛地方有冷飯塩全部熱苦森島然船暑帰予約運転観光性動無明便利受付問題同集始終教祭参加者急決知正親忙特別喜幸成合格試験式市商品製機員調悪考能省重軽静早洗満都神寺仏歴史世界心紀的禁説具博館必要階油紙温度活議室寒点服売貸返変用選画卒業病若映夫妻両不寝",
    ],
  }, // 初級2 Elementary 2: 144
  {
    level: "A2/B1",
    kanji: [
      ..."曜弱勝負対庭公園院交勤危遠以健康材量米夕定訪経切座立信法難習級初相恋最席招職給関係愛談配様続飛更忘助航力協担当報告連絡募輸形漢字答質解表現型例練",
    ],
  }, // 初中級 Pre-Intermediate: 72
  {
    level: "B1-1",
    kanji: [
      ..."主婦在歳娘師専門声堂身情換個適皮鉄板面固裏焼簡単達誘県曲感泣笑許開取泉過湯呂接泊値段宿申暮濯準備退由美術展次比内容浅想像章実際深違象武柔倍伝進失尊敬礼精未夢移昔建設代号第位向記州統湖景根順君戚散果",
    ],
  }, // 中級1 Intermediate 1: 98
  {
    level: "B1-2",
    kanji: [
      ..."得宅期印流直並優欲吸込紅葉可畑背帯植遊氷柱蔵庫効疲研究迷治頼原因医役応舞台呼組演各普努穴数増析般種類届区拡器税整脱消費落払価包装石炭死引涙顔技評判確労恥停置遅押反列割降共快戦残完常亡周辺困乱",
    ],
  }, // 中級2 Intermediate 2: 95
];

// Android unpacks the bundled DB to cache/ExponentAsset-<hash>.db (~93 MB) for the
// import and never removes it; every app version left one more behind, and low-storage
// phones then failed the 1.6.9 reimport with SQLITE_FULL
const deleteCachedDbAssets = () => {
  try {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof File && /^ExponentAsset-.*\.db$/.test(entry.name))
        entry.delete();
    }
  } catch (error) {
    console.warn("[database] cache cleanup failed:", error);
  }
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

  // Only when missing: on Android the import first unpacks the ~93 MB asset into
  // the cache, so calling it on every launch would keep that copy around
  if (!dbFile.exists) {
    deleteCachedDbAssets(); // older versions' unpacked copies, to free space first
    await SQLite.importDatabaseFromAssetAsync(APP_DATA_DB_NAME, {
      assetId: require("../assets/kanaji_data.db"),
    });
  }
  deleteCachedDbAssets();

  // Store the current schema version
  await AsyncStorage.setItem(DB_VERSION_KEY, String(DB_SCHEMA_VERSION));

  // Open the database
  appDataDb = await SQLite.openDatabaseAsync(APP_DATA_DB_NAME);

  // The bundled DB ships without secondary indexes, so every vocab lookup
  // scanned ~50k-row tables. Built once on the device copy (~10 ms each on a
  // Mac), no-ops afterwards; a reimport rebuilds them.
  await appDataDb.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_vke_entry ON vocab_kanji_element(entry_id);
    CREATE INDEX IF NOT EXISTS idx_vkae_entry ON vocab_kana_element(entry_id);
    CREATE INDEX IF NOT EXISTS idx_vs_entry ON vocab_sense(entry_id);
    CREATE INDEX IF NOT EXISTS idx_vke_reading ON vocab_kanji_element(reading);
    CREATE INDEX IF NOT EXISTS idx_vkae_reading ON vocab_kana_element(reading);
    CREATE INDEX IF NOT EXISTS idx_kr_radical ON kanji_radical(radical);
    CREATE INDEX IF NOT EXISTS idx_kc_class ON kanji_classification(class);
    CREATE INDEX IF NOT EXISTS idx_vdc_deck ON vocab_deck_card(deck);
  `);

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
  await migrateUserSchema(userDb);

  return userDb;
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
