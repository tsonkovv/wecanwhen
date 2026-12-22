package app.wecanwhen;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the website sends for the widget (src/lib/widgetFeed.ts, v 1) and what to show from it
 * at a given moment. No Android classes, so it runs in plain unit tests.
 */
final class NextTogether {
    static final int VERSION = 1;
    private static final int MAX_TEXT = 4_000;

    final String lang;
    final List<Item> items;

    static final class Item {
        final boolean plan;
        final String part;
        final long start;
        final long end;
        final boolean allDay;

        Item(boolean plan, String part, long start, long end, boolean allDay) {
            this.plan = plan;
            this.part = part;
            this.start = start;
            this.end = end;
            this.allDay = allDay;
        }
    }

    private NextTogether(String lang, List<Item> items) {
        this.lang = lang;
        this.items = items;
    }

    /** Null when it isn't ours or is from a version this app doesn't know: the widget then keeps what it had. */
    static NextTogether parse(String text) {
        if (text == null || text.length() > MAX_TEXT) return null;
        try {
            JSONObject o = new JSONObject(text);
            if (o.getInt("v") != VERSION) return null;
            JSONArray list = o.getJSONArray("items");
            List<Item> items = new ArrayList<>();
            for (int i = 0; i < list.length(); i++) {
                JSONObject x = list.getJSONObject(i);
                Item item = new Item("plan".equals(x.getString("kind")), x.getString("part"), x.getLong("start"), x.getLong("end"), x.optBoolean("allDay"));
                if (item.end > item.start) items.add(item);
            }
            return new NextTogether(o.getString("lang"), items);
        } catch (JSONException e) {
            return null;
        }
    }

    /** The first one that isn't over, or null. */
    Item at(long now) {
        for (Item i : items) if (i.end > now) return i;
        return null;
    }

    /** Calendar days from now to the start, in the phone's time zone (0 = today, 1 = tomorrow). */
    static long daysUntil(long start, long now, ZoneId zone) {
        return ChronoUnit.DAYS.between(day(now, zone), day(start, zone));
    }

    /** When the words next change: the item starts, ends, or a new day begins. */
    long nextChange(long now, ZoneId zone) {
        long midnight = day(now, zone).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
        Item i = at(now);
        if (i == null) return midnight;
        return Math.min(midnight, i.start > now ? i.start : i.end);
    }

    private static LocalDate day(long ms, ZoneId zone) {
        return Instant.ofEpochMilli(ms).atZone(zone).toLocalDate();
    }
}
