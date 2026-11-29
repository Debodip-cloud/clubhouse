import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowRight, BookOpen, CalendarDays, Check, Clock3, Code2, Compass,
  LayoutDashboard, MapPin, Plus, Puzzle, Search, Ticket, Users, Wrench,
} from 'lucide-react';
import './styles.css';

const topics = ['Scratch', 'Web development', 'Robotics', 'Python'] as const;
const topicIcons = { Scratch: Puzzle, 'Web development': Code2, Robotics: Wrench, Python: BookOpen };
type Topic = typeof topics[number];
type Session = {
  id: string; title: string; description: string; topic: Topic;
  venue: string; startsAt: string; capacity: number; available: number;
};
type View = 'Explore' | 'My bookings' | 'Staff dashboard';
type Receipts = Record<string, string>;

const receiptKey = 'clubhouse.receipts';
const dateOptions = { timeZone: 'Europe/London' };
const dayFormat = new Intl.DateTimeFormat('en-GB', { ...dateOptions, weekday: 'short', day: 'numeric', month: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { ...dateOptions, hour: 'numeric', minute: '2-digit' });

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? (response.status === 401 ? 'The staff access code was incorrect.' : 'Something went wrong. Please try again.'));
  }
  return response.status === 204 ? undefined as T : response.json();
}

function readReceipts(): Receipts {
  try {
    return JSON.parse(localStorage.getItem(receiptKey) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function App() {
  const [view, setView] = useState<View>('Explore');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [receipts, setReceipts] = useState<Receipts>(readReceipts);
  const [filter, setFilter] = useState<Topic | 'All topics'>('All topics');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [loadError, setLoadError] = useState('');

  async function refresh() {
    try {
      setSessions(await api<Session[]>('/sessions'));
      setLoadError('');
    } catch {
      setLoadError('Sessions could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function goTo(next: View) {
    setView(next);
    setNotice(undefined);
    void refresh();
  }

  function saveReceipts(next: Receipts) {
    setReceipts(next);
    try {
      localStorage.setItem(receiptKey, JSON.stringify(next));
    } catch {
      // Retain the receipt in memory if browser storage is unavailable.
    }
  }

  async function changeBooking(session: Session) {
    setPending(session.id);
    setNotice(undefined);
    try {
      const receipt = receipts[session.id];
      if (receipt) {
        await api<void>(`/sessions/${session.id}/bookings/${receipt}`, { method: 'DELETE' });
        const next = { ...receipts };
        delete next[session.id];
        saveReceipts(next);
        setNotice({ text: `Booking cancelled for ${session.title}.` });
      } else {
        const { bookingId } = await api<{ bookingId: string }>(`/sessions/${session.id}/bookings`, { method: 'POST' });
        saveReceipts({ ...receipts, [session.id]: bookingId });
        setNotice({ text: `You booked a place at ${session.title}.` });
      }
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      await refresh();
      setPending('');
    }
  }

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending('create');
    setNotice(undefined);
    try {
      const startsAt = new Date(String(fields.get('startsAt'))).toISOString();
      await api<Session>('/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Staff-Code': String(fields.get('code')) },
        body: JSON.stringify({
          title: fields.get('title'), description: fields.get('description'), topic: fields.get('topic'),
          venue: fields.get('venue'), startsAt, capacity: Number(fields.get('capacity')),
        }),
      });
      form.reset();
      setNotice({ text: 'Session published. Visitors can now book a place.' });
      await refresh();
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setPending('');
    }
  }

  const booked = sessions.filter(session => receipts[session.id]);
  const matching = sessions.filter(session =>
    (filter === 'All topics' || session.topic === filter) &&
    `${session.title} ${session.description} ${session.venue}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  function cards(items: Session[], empty: string) {
    if (loading) return <p className="empty" role="status">Loading sessions…</p>;
    if (loadError) return <div className="empty"><p role="alert">{loadError}</p><button className="button outline" onClick={refresh}>Try again</button></div>;
    if (items.length === 0) return <p className="empty">{empty}</p>;
    return <div className="session-grid">{items.map(session => {
      const Icon = topicIcons[session.topic];
      const hasBooking = Boolean(receipts[session.id]);
      return <article className="session-card" key={session.id}>
        <div className="card-top">
          <span className={`topic-icon topic-${topics.indexOf(session.topic)}`}><Icon size={23} aria-hidden="true" /></span>
          <span className={session.available === 0 ? 'availability full' : 'availability'}><span />{session.available === 0 ? 'Fully booked' : `${session.available} ${session.available === 1 ? 'place' : 'places'} left`}</span>
        </div>
        <p className="topic-name">{session.topic}</p>
        <h3>{session.title}</h3>
        <p className="session-description">{session.description}</p>
        <dl className="details">
          <div><dt><CalendarDays size={15} aria-hidden="true" /><span className="sr-only">Date</span></dt><dd>{dayFormat.format(new Date(session.startsAt))}</dd></div>
          <div><dt><Clock3 size={15} aria-hidden="true" /><span className="sr-only">Time</span></dt><dd>{timeFormat.format(new Date(session.startsAt))}</dd></div>
          <div><dt><MapPin size={15} aria-hidden="true" /><span className="sr-only">Venue</span></dt><dd>{session.venue}</dd></div>
        </dl>
        <button
          className={`button card-button ${hasBooking ? 'outline' : ''}`}
          aria-label={`${hasBooking ? 'Cancel booking for' : 'Book a place at'} ${session.title}`}
          disabled={Boolean(pending) || (!hasBooking && session.available === 0)}
          onClick={() => changeBooking(session)}
        >{pending === session.id ? 'Saving…' : hasBooking ? 'Cancel booking' : 'Book a place'}{!hasBooking && <ArrowRight size={17} aria-hidden="true" />}</button>
      </article>;
    })}</div>;
  }

  return <>
    <header className="header">
      <div className="shell header-inner">
        <button className="wordmark" onClick={() => goTo('Explore')} aria-label="Clubhouse home">
          <span className="brand-icon"><Code2 size={21} aria-hidden="true" /></span> clubhouse<span className="brand-period">.</span>
        </button>
        <nav aria-label="Main navigation">
          <button aria-current={view === 'Explore' ? 'page' : undefined} onClick={() => goTo('Explore')}><Compass size={17} aria-hidden="true" />Explore</button>
          <button aria-current={view === 'My bookings' ? 'page' : undefined} onClick={() => goTo('My bookings')}><Ticket size={17} aria-hidden="true" />My bookings</button>
          <button aria-current={view === 'Staff dashboard' ? 'page' : undefined} onClick={() => goTo('Staff dashboard')}><LayoutDashboard size={17} aria-hidden="true" />Staff dashboard</button>
        </nav>
      </div>
    </header>
    <main className="shell">
      {view === 'Explore' && <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">Find your next<br /><em>coding club.</em></h1>
          <p>Explore hands-on sessions in Scratch, web development, robotics, and Python.</p>
          <a className="button hero-button" href="#sessions">Browse sessions <ArrowDown size={17} aria-hidden="true" /></a>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="terminal-window">
            <div className="terminal-bar"><span /><span /><span /></div>
            <div className="terminal-code"><b>&lt;</b><i>/</i><b>&gt;</b></div>
          </div>
          <span className="art-puzzle"><Puzzle size={29} /></span>
          <span className="art-cursor">✦</span>
          <span className="art-dot" />
        </div>
      </section>}
      {notice && <div className={notice.error ? 'notice notice-error' : 'notice'} role={notice.error ? 'alert' : 'status'}>
        {!notice.error && <Check size={18} aria-hidden="true" />}{notice.text}
      </div>}
      {view === 'Explore' && <section className="content" id="sessions" aria-labelledby="sessions-title">
        <div className="section-heading">
          <div><h2 id="sessions-title">Upcoming sessions</h2><p>Choose a session and book your place.</p></div>
          <label className="search"><Search size={18} aria-hidden="true" /><span className="sr-only">Search sessions</span>
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search sessions" />
          </label>
        </div>
        <div className="filters" aria-label="Filter by topic">
          {(['All topics', ...topics] as const).map(topic => <button key={topic} aria-pressed={topic === filter} onClick={() => setFilter(topic)}>{topic}</button>)}
        </div>
        {cards(matching, 'No upcoming sessions match your search.')}
      </section>}
      {view === 'My bookings' && <section className="content">
        <div className="section-heading"><div><h1>My bookings</h1><p>Upcoming places booked in this browser.</p></div></div>
        {cards(booked, 'You haven’t booked an upcoming session yet.')}
        <button className="button outline back-button" onClick={() => goTo('Explore')}>Explore sessions <ArrowRight size={17} aria-hidden="true" /></button>
      </section>}
      {view === 'Staff dashboard' && <section className="content">
        <div className="section-heading"><div><h1>Staff dashboard</h1><p>Publish sessions and monitor how many places are left.</p></div></div>
        <div className="staff-grid">
          <form className="staff-form" onSubmit={createSession}>
            <h2>Create a session</h2>
            <label>Title<input name="title" required maxLength={70} /></label>
            <label>Description<textarea name="description" required maxLength={240} rows={3} /></label>
            <div className="form-row">
              <label>Topic<select name="topic">{topics.map(topic => <option key={topic}>{topic}</option>)}</select></label>
              <label>Venue<input name="venue" required maxLength={70} /></label>
            </div>
            <div className="form-row">
              <label>Start date and time (device time)<input name="startsAt" type="datetime-local" required /></label>
              <label>Capacity<input name="capacity" type="number" min={1} max={100} defaultValue={8} required /></label>
            </div>
            <label>Staff access code<input name="code" type="password" required /></label>
            <button className="button" disabled={Boolean(pending)}><Plus size={17} aria-hidden="true" />{pending === 'create' ? 'Publishing…' : 'Publish session'}</button>
          </form>
          <div className="staff-list">
            <h2>Upcoming sessions</h2>
            {loading && <p>Loading sessions…</p>}
            {loadError && <p role="alert">{loadError} <button className="text-button" onClick={refresh}>Retry</button></p>}
            {!loading && !loadError && sessions.length === 0 && <p>No upcoming sessions.</p>}
            <ul>{sessions.map(session => <li key={session.id}><div><strong>{session.title}</strong><span>{dayFormat.format(new Date(session.startsAt))} · {session.venue}</span></div>
              <span className="staff-capacity" title={`${session.available} places left`}><Users size={16} aria-hidden="true" />{session.capacity - session.available}/{session.capacity} booked</span></li>)}</ul>
            <button className="button outline" onClick={refresh}>Refresh availability</button>
          </div>
        </div>
      </section>}
    </main>
    <footer className="shell footer"><span>Clubhouse</span><span>Session times shown in UK time</span></footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
