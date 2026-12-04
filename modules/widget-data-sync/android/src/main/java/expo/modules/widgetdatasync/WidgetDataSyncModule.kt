package expo.modules.widgetdatasync

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WidgetDataSyncModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WidgetDataSync")

    // Kanji of the day (JSON from lib/widget-snapshot.ts), then redraw the widgets
    Function("setKanjiOfTheDay") { json: String ->
      val context = appContext.reactContext ?: return@Function
      KanjiWidgetProvider.save(context, json)
    }
  }
}
