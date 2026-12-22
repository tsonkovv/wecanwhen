package app.wecanwhen;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.time.ZoneId;
import java.util.Date;
import java.util.Locale;

/** "Next evening together / Tomorrow / Tue 22 Dec, 19:00–22:00" on the home screen. Tap opens the app. */
public final class TogetherWidget extends AppWidgetProvider {
    private static final String PREFS = "widget";
    private static final String FEED = "feed";

    /** Called with every message from the website. Unknown text is ignored. */
    static void save(Context context, String text) {
        if (NextTogether.parse(text) == null) return;
        prefs(context).edit().putString(FEED, text).apply();
        refresh(context);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TogetherWidget.class));
        if (ids.length > 0) draw(context, manager, ids);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        draw(context, manager, ids);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (Intent.ACTION_TIMEZONE_CHANGED.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action)) refresh(context);
    }

    @Override
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(updateIntent(context));
    }

    private static void draw(Context context, AppWidgetManager manager, int[] ids) {
        long now = System.currentTimeMillis();
        ZoneId zone = ZoneId.systemDefault();
        NextTogether feed = NextTogether.parse(prefs(context).getString(FEED, null));
        Context words = feed == null ? context : inLanguage(context, feed.lang);
        NextTogether.Item item = feed == null ? null : feed.at(now);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_together);
        if (item == null) {
            views.setTextViewText(R.id.widget_label, context.getString(R.string.app_name));
            views.setTextViewText(R.id.widget_big, words.getString(R.string.find_time));
            views.setTextViewText(R.id.widget_when, words.getString(R.string.empty_line));
        } else {
            views.setTextViewText(R.id.widget_label, label(words, item, now));
            views.setTextViewText(R.id.widget_big, until(words, item, now, zone));
            views.setTextViewText(R.id.widget_when, when(words, item, now));
        }
        views.setViewVisibility(R.id.widget_when, View.VISIBLE);
        Intent open = new Intent(context, LauncherActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        manager.updateAppWidget(ids, views);

        // Not exact and doesn't wake the phone: it needs no permission, and the widget is only seen when the screen is on.
        if (item != null) context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, feed.nextChange(now, zone) + 1_000, updateIntent(context));
    }

    private static String label(Context words, NextTogether.Item item, long now) {
        if (item.plan) return words.getString(R.string.next_plan);
        if (item.start <= now) return words.getString(R.string.free_now);
        switch (item.part) {
            case "morning": return words.getString(R.string.next_morning);
            case "afternoon": return words.getString(R.string.next_afternoon);
            case "night": return words.getString(R.string.next_night);
            default: return words.getString(R.string.next_evening);
        }
    }

    private static String until(Context words, NextTogether.Item item, long now, ZoneId zone) {
        if (item.start <= now) return words.getString(R.string.right_now);
        long days = NextTogether.daysUntil(item.start, now, zone);
        if (days <= 0) return words.getString(R.string.later_today);
        if (days == 1) return words.getString(R.string.tomorrow);
        return words.getResources().getQuantityString(R.plurals.in_days, (int) days, (int) days);
    }

    private static String when(Context words, NextTogether.Item item, long now) {
        java.text.DateFormat time = DateFormat.getTimeFormat(words);
        if (item.start <= now && !item.allDay) return words.getString(R.string.until, time.format(new Date(item.end)));
        Locale locale = words.getResources().getConfiguration().getLocales().get(0);
        String day = new SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, "EEEdMMM"), locale).format(new Date(item.start));
        String hours = item.allDay ? words.getString(R.string.all_day) : time.format(new Date(item.start)) + "–" + time.format(new Date(item.end));
        return day + " · " + hours;
    }

    /** The language picked in the app, which can differ from the phone's. */
    private static Context inLanguage(Context context, String lang) {
        Configuration c = new Configuration(context.getResources().getConfiguration());
        // Keep the phone's own region when it speaks the same language (en-US keeps its date order).
        if (!c.getLocales().get(0).getLanguage().equals(lang)) c.setLocale(Locale.forLanguageTag(lang));
        return context.createConfigurationContext(c);
    }

    private static PendingIntent updateIntent(Context context) {
        int[] ids = AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, TogetherWidget.class));
        Intent i = new Intent(context, TogetherWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        return PendingIntent.getBroadcast(context, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
