// R8 on release builds exhausted the default 2 GB Gradle heap ("JVM garbage
// collector is thrashing"). Give the daemon more room.
const { withGradleProperties } = require("expo/config-plugins");

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.key !== "org.gradle.jvmargs");
    c.modResults.push({
      type: "property",
      key: "org.gradle.jvmargs",
      value: "-Xmx6g -XX:MaxMetaspaceSize=1g",
    });
    return c;
  });
