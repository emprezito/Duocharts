import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw, X } from 'lucide-react';
import { loadCalendar, type CalendarEvent } from '../lib/api';

export type CalendarPanelProps = {
  onClose: () => void;
};

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY'];
const WEEK_MS = 7 * 86400000;

function weekRange(offset: number): { start: number; end: number } {
  const now = new Date();
  const weekday = (now.getUTCDay() + 6) % 7;
  const start =
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - weekday) + offset * WEEK_MS;
  return { start, end: start + WEEK_MS - 1000 };
}

function dayLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

function timeLabel(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString('en-GB', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function CalendarPanel({ onClose }: CalendarPanelProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [impact, setImpact] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [currency, setCurrency] = useState('all');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const range = useMemo(() => weekRange(weekOffset), [weekOffset]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError('');
    loadCalendar({
      start: new Date(range.start).toISOString(),
      end: new Date(range.end).toISOString(),
      impact: impact === 'all' ? undefined : impact,
      currency: currency === 'all' ? undefined : [currency],
    })
      .then((payload) => setEvents(Array.isArray(payload.events) ? payload.events : []))
      .catch((cause) =>
        setError(cause instanceof Error ? cause.message : 'Could not load the calendar'),
      )
      .finally(() => setLoading(false));
  }, [currency, impact, range.end, range.start]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const groups = useMemo(() => {
    const byDay = new Map<string, CalendarEvent[]>();
    for (const event of [...events].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
      const ms = Date.parse(event.time);
      const key = Number.isFinite(ms) ? dayLabel(ms) : 'Unknown date';
      const bucket = byDay.get(key);
      if (bucket) bucket.push(event);
      else byDay.set(key, [event]);
    }
    return [...byDay.entries()];
  }, [events]);

  return (
    <aside className="chart-panel" aria-label="Economic calendar">
      <header className="chart-panel-head">
        <span className="chart-panel-title">
          <CalendarDays size={15} />
          Economic calendar
        </span>
        <span className="chart-panel-actions">
          <button type="button" aria-label="Refresh calendar" onClick={refresh} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <button type="button" aria-label="Close calendar" onClick={onClose}>
            <X size={16} />
          </button>
        </span>
      </header>

      <div className="calendar-controls">
        <div className="calendar-week">
          <button type="button" aria-label="Previous week" onClick={() => setWeekOffset((value) => value - 1)}>
            <ChevronLeft size={16} />
          </button>
          <span>
            {dayLabel(range.start)} - {dayLabel(range.end)}
          </span>
          <button type="button" aria-label="Next week" onClick={() => setWeekOffset((value) => value + 1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="calendar-filters">
          <select
            aria-label="Minimum impact"
            value={impact}
            onChange={(event) => setImpact(event.target.value as typeof impact)}
          >
            <option value="all">All impact</option>
            <option value="low">Low+</option>
            <option value="medium">Medium+</option>
            <option value="high">High</option>
          </select>
          <select
            aria-label="Currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            <option value="all">All currencies</option>
            {CURRENCIES.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? <p className="chart-panel-error">{error}</p> : null}

      <div className="calendar-list">
        {loading && !events.length ? (
          <p className="chart-panel-empty">
            <Loader2 size={14} className="spin" /> Loading events…
          </p>
        ) : null}
        {!loading && !events.length && !error ? (
          <p className="chart-panel-empty">No events for this range.</p>
        ) : null}
        {groups.map(([day, entries]) => (
          <section key={day} className="calendar-day">
            <h3>{day}</h3>
            {entries.map((event) => (
              <article key={event.id} className={`calendar-event is-${event.impact}`}>
                <div className="calendar-event-top">
                  <span className="calendar-time">{timeLabel(event.time)}</span>
                  <span className="calendar-currency">{event.currency}</span>
                  <span className={`calendar-impact is-${event.impact}`}>{event.impact}</span>
                </div>
                <p className="calendar-title">{event.title}</p>
                <div className="calendar-values">
                  <span>
                    Actual <b>{event.actual ?? '—'}</b>
                  </span>
                  <span>
                    Forecast <b>{event.forecast ?? '—'}</b>
                  </span>
                  <span>
                    Previous <b>{event.previous ?? '—'}</b>
                  </span>
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>

      <footer className="chart-panel-foot">Macro calendar by Meridian. Times are UTC.</footer>
    </aside>
  );
}

