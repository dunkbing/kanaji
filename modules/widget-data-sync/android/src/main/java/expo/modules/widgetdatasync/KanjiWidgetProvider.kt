package expo.modules.widgetdatasync

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Home-screen "Kanji of the day". The app writes the coming days (see
// syncKanjiWidget in lib/widget-snapshot.ts); this only picks today's entry.
class KanjiWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = render(context)
    ids.forEach { manager.updateAppWidget(it, views) }
  }

  companion object {
    private const val PREFS = "kanaji_widget"
    private const val KEY = "kanjiOfTheDay"

    fun save(context: Context, json: String) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, KanjiWidgetProvider::class.java))
      if (ids.isNotEmpty()) {
        val views = render(context)
        ids.forEach { manager.updateAppWidget(it, views) }
      }
    }

    private fun render(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.kanji_widget)
      val entry = today(context)
      var link = "kanaji://"
      if (entry == null) {
        views.setTextViewText(R.id.kanji_widget_label, context.getString(R.string.kanji_widget_name))
        views.setTextViewText(R.id.kanji_widget_kanji, "漢")
        views.setTextViewText(R.id.kanji_widget_reading, "")
        views.setTextViewText(R.id.kanji_widget_meaning, context.getString(R.string.kanji_widget_open_app))
        views.setViewVisibility(R.id.kanji_widget_level, View.GONE)
      } else {
        views.setTextViewText(R.id.kanji_widget_label, entry.first)
        val day = entry.second
        val kanji = day.optString("kanji")
        views.setTextViewText(R.id.kanji_widget_kanji, kanji)
        views.setTextViewText(R.id.kanji_widget_reading, day.optString("reading"))
        views.setTextViewText(R.id.kanji_widget_meaning, day.optString("meaning"))
        val level = day.optString("level")
        views.setTextViewText(R.id.kanji_widget_level, level)
        views.setViewVisibility(R.id.kanji_widget_level, if (level.isEmpty()) View.GONE else View.VISIBLE)
        link = "kanaji://kanji/" + Uri.encode(kanji)
      }
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(context.packageName)
      val pending = PendingIntent.getActivity(
        context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      views.setOnClickPendingIntent(R.id.kanji_widget_root, pending)
      return views
    }

    // (label, today's day entry), or null before the app has written anything
    private fun today(context: Context): Pair<String, JSONObject>? {
      val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
      return try {
        val data = JSONObject(json)
        val days = data.getJSONArray("days")
        if (days.length() == 0) return null
        val key = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        var match: JSONObject? = null
        for (i in 0 until days.length()) {
          if (days.getJSONObject(i).optString("day") == key) match = days.getJSONObject(i)
        }
        // App not opened for longer than the written days: keep rotating through them
        val fallback = days.getJSONObject(((System.currentTimeMillis() / 86_400_000L) % days.length()).toInt())
        Pair(data.optString("label"), match ?: fallback)
      } catch (e: Exception) {
        null
      }
    }
  }
}
