package app.wecanwhen;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import org.junit.Test;

public class NextTogetherTest {
    private static final ZoneId PRAGUE = ZoneId.of("Europe/Prague");

    private static long at(String local) {
        return LocalDateTime.parse(local).atZone(PRAGUE).toInstant().toEpochMilli();
    }

    private static String item(String kind, String from, String to) {
        return "{\"kind\":\"" + kind + "\",\"part\":\"evening\",\"start\":" + at(from) + ",\"end\":" + at(to) + ",\"allDay\":false}";
    }

    private static NextTogether feed(String... items) {
        return NextTogether.parse("{\"v\":1,\"lang\":\"cs\",\"items\":[" + String.join(",", items) + "]}");
    }

    @Test
    public void movesOnWhenOneIsOver() {
        NextTogether f = feed(item("free", "2026-12-23T18:00", "2026-12-23T22:00"), item("plan", "2026-12-25T18:00", "2026-12-25T22:00"));
        assertEquals("cs", f.lang);
        assertEquals(at("2026-12-23T18:00"), f.at(at("2026-12-23T21:59")).start);
        assertTrue(f.at(at("2026-12-23T22:00")).plan);
        assertNull(f.at(at("2026-12-25T22:00")));
    }

    @Test
    public void countsCalendarDaysAcrossTheClockChange() {
        assertEquals(1, NextTogether.daysUntil(at("2026-12-23T00:30"), at("2026-12-22T23:30"), PRAGUE));
        assertEquals(0, NextTogether.daysUntil(at("2026-12-22T23:30"), at("2026-12-22T00:10"), PRAGUE));
        assertEquals(1, NextTogether.daysUntil(at("2027-03-28T23:30"), at("2027-03-27T12:00"), PRAGUE));
    }

    @Test
    public void wakesForStartEndAndMidnight() {
        NextTogether f = feed(item("free", "2026-12-23T18:00", "2026-12-23T22:00"));
        assertEquals(at("2026-12-23T00:00"), f.nextChange(at("2026-12-22T12:00"), PRAGUE));
        assertEquals(at("2026-12-23T18:00"), f.nextChange(at("2026-12-23T12:00"), PRAGUE));
        assertEquals(at("2026-12-23T22:00"), f.nextChange(at("2026-12-23T19:00"), PRAGUE));
    }

    @Test
    public void ignoresWhatIsNotOurs() {
        assertNull(NextTogether.parse(null));
        assertNull(NextTogether.parse(""));
        assertNull(NextTogether.parse("{\"v\":2,\"lang\":\"en\",\"items\":[]}"));
        assertNull(NextTogether.parse("{\"v\":1,\"lang\":\"en\"}"));
        assertTrue(feed().items.isEmpty());
        assertTrue(feed(item("free", "2026-12-23T22:00", "2026-12-23T18:00")).items.isEmpty());
    }
}
