package expo.modules.widgetdatasync

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

// Home-screen "Today": reviews due, reviews done today and the day streak.
// The app writes the snapshot on launch and when it is left (syncTodayWidget in
// lib/widget-snapshot.ts), same JSON as the iOS widget (targets/widget/today-widget.swift).
// shortcut: redrawn every 30 min (Android's minimum), so a review falling due can take
// up to 30 min to be counted; schedule an alarm at the next due time if that matters.
class TodayWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = render(context)
    ids.forEach { manager.updateAppWidget(it, views) }
  }

  companion object {
    private const val PREFS = "kanaji_widget"
    private const val KEY = "todaySnapshot"

    fun save(context: Context, json: String) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
      if (ids.isNotEmpty()) {
        val views = render(context)
        ids.forEach { manager.updateAppWidget(it, views) }
      }
    }

    private fun render(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.today_widget)
      val json = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
      val snapshot = try { json?.let { JSONObject(it) } } catch (e: Exception) { null }
      val labels = snapshot?.optJSONObject("labels")
      val stats = snapshot?.let { stats(it, System.currentTimeMillis()) } ?: Triple(0, 0, 0)

      views.setTextViewText(
        R.id.today_widget_title,
        labels?.optString("title")?.ifEmpty { null } ?: context.getString(R.string.today_widget_name),
      )
      views.setTextViewText(R.id.today_widget_due, stats.first.toString())
      views.setTextColor(
        R.id.today_widget_due,
        context.getColor(if (stats.first > 0) R.color.kanji_widget_accent else R.color.kanji_widget_text),
      )
      views.setTextViewText(
        R.id.today_widget_due_label,
        labels?.optString("due")?.ifEmpty { null } ?: context.getString(R.string.today_widget_due),
      )
      views.setTextViewText(R.id.today_widget_reviewed, "✓ ${stats.second}")
      views.setTextViewText(R.id.today_widget_streak, "🔥 ${stats.third}")

      val intent = Intent(Intent.ACTION_VIEW, Uri.parse("kanaji://practice")).setPackage(context.packageName)
      val pending = PendingIntent.getActivity(
        context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      views.setOnClickPendingIntent(R.id.today_widget_root, pending)
      return views
    }

    /** (due, reviewed today, streak) as they stand at [now]; mirrors TodaySnapshot.stats in Swift. */
    fun stats(snapshot: JSONObject, now: Long): Triple<Int, Int, Int> {
      var due = snapshot.optInt("dueNow")
      val upcoming = snapshot.optJSONArray("upcoming")
      if (upcoming != null) for (i in 0 until upcoming.length()) if (upcoming.optDouble(i) <= now) due++

      val today = Calendar.getInstance().apply { timeInMillis = now }
      val updated = Calendar.getInstance().apply { timeInMillis = snapshot.optLong("updatedAt") }
      val sameDay = today.get(Calendar.YEAR) == updated.get(Calendar.YEAR) &&
        today.get(Calendar.DAY_OF_YEAR) == updated.get(Calendar.DAY_OF_YEAR)
      val reviewed = if (sameDay) snapshot.optInt("todayReviews") else 0

      // The streak holds while the last review was today or yesterday
      val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
      val todayKey = format.format(today.time)
      val yesterdayKey = format.format((today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -1) }.time)
      val last = if (snapshot.isNull("lastReviewDay")) null else snapshot.optString("lastReviewDay")
      val streak = if (last == todayKey || last == yesterdayKey) snapshot.optInt("streak") else 0
      return Triple(due, reviewed, streak)
    }
  }
}
