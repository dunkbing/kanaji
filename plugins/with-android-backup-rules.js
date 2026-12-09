// Android Auto Backup skips an app entirely when its data is over 25 MB. The
// 75 MB kanji DB copied into files/SQLite pushed us over, so the user's progress
// was never backed up. Exclude it; initAppDataDatabase re-imports it from assets.
const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");

const EXCLUDES = [
  "kanaji_data.db",
  "kanaji_data.db-wal",
  "kanaji_data.db-shm",
  "kanaji_data.db-journal",
]
  .map((f) => `<exclude domain="file" path="SQLite/${f}"/>`)
  .join("\n    ");

// Android 11 and lower
const FULL_BACKUP_CONTENT = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    ${EXCLUDES}
</full-backup-content>
`;

// Android 12+
const DATA_EXTRACTION_RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    ${EXCLUDES}
  </cloud-backup>
  <device-transfer>
    ${EXCLUDES}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = (config) => {
  config = withDangerousMod(config, [
    "android",
    (cfg) => {
      const dir = path.join(
        cfg.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "backup_rules.xml"), FULL_BACKUP_CONTENT);
      fs.writeFileSync(
        path.join(dir, "data_extraction_rules.xml"),
        DATA_EXTRACTION_RULES,
      );
      return cfg;
    },
  ]);
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const app = manifest.application[0].$;
    app["android:allowBackup"] = "true";
    app["android:fullBackupContent"] = "@xml/backup_rules";
    app["android:dataExtractionRules"] = "@xml/data_extraction_rules";
    // Some SDKs ship their own rules; ours win.
    const replace = new Set(
      (app["tools:replace"] ?? "").split(",").filter(Boolean),
    );
    ["android:fullBackupContent", "android:dataExtractionRules"].forEach((a) =>
      replace.add(a),
    );
    app["tools:replace"] = [...replace].join(",");
    return cfg;
  });
};
