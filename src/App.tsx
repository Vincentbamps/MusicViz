import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { motion } from 'framer-motion';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Database,
  Download,
  ExternalLink,
  FileDown,
  Headphones,
  Info,
  Library,
  ListVideo,
  Maximize2,
  Moon,
  Music2,
  Pause,
  PauseCircle,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
  type LucideProps,
} from 'lucide-react';

const STORAGE_KEY = 'musicviz_data';
const PAGE_SIZE = 10;
const DAY_MS = 86_400_000;

const DEFAULT_SETTINGS: MusicVizSettings = {
  trackingEnabled: true,
  backgroundTracking: true,
  playlistTracking: true,
  skipTracking: true,
  earlySkipSeconds: 30,
  positionJumpSeconds: 15,
  naturalEndGraceSeconds: 5,
  heartbeatSeconds: 30,
  genreEnrichment: true,
  loadArtwork: true,
  retentionDays: 365,
  dashboardRefreshSeconds: 30,
  defaultRange: 30,
  theme: 'dark',
  animations: true,
  compactRows: false,
  showAlbumDetails: true,
};

const GENRE_COLORS: Record<string, string> = {
  Pop: '#b9f24c',
  Electronic: '#6968ff',
  'Hip-Hop': '#ff8a5b',
  Rock: '#ff6b6b',
  'R&B': '#d877ff',
  Alternative: '#56a8ff',
  Indie: '#46c9b5',
  House: '#ffce56',
  Latin: '#ff6b82',
  Soul: '#a5dc62',
  Jazz: '#42d6c5',
  Classical: '#d8b4fe',
  Country: '#d6a85f',
  Reggae: '#68d391',
  Ambient: '#70c1e8',
  Unknown: '#5a5a5a',
};

interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  genre: string;
  genres?: string[];
  genreSource?: 'musicbrainz' | 'deezer' | 'manual' | 'heuristic';
  genreLookupStatus?: string;
  metadataOverridden?: boolean;
  genreLookupVersion?: number;
  genreFetchedAt?: number;
  genreConfidence?: number;
  musicbrainzRecordingId?: string;
  musicbrainzArtistId?: string;
  deezerTrackId?: number;
  deezerAlbumId?: number;
  playlistIds?: string[];
  duration: number;
  addedAt: number;
  plays: number;
  totalListenTime: number;
  skips: number;
  sessionCount?: number;
  totalCompletion?: number;
  completedSessions?: number;
  lastCompletion?: number;
  lastPlayedAt: number;
  firstPlayedAt: number;
}

interface TrackAggregate {
  plays: number;
  listenTime: number;
  skips: number;
  sessions?: number;
  completionTotal?: number;
  completionTracked?: boolean;
}

interface DailyEntry {
  date: string;
  plays: number;
  listenTime: number;
  skips: number;
  uniqueTracks: number;
  byTrack?: Record<string, TrackAggregate>;
}

interface CurrentSession {
  trackId: string;
  startedAt: number;
  listenTime: number;
  skipped: boolean;
  active?: boolean;
  lastTickAt?: number;
  maxPosition?: number;
  playlistId?: string;
  playlistTitle?: string;
}

interface PlaylistTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  artworkUrl?: string;
}

interface PlaylistSnapshot {
  id: string;
  title: string;
  url: string;
  tracks: PlaylistTrack[];
  trackCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  lastPlayedAt?: number;
  plays?: number;
  totalListenTime?: number;
  skips?: number;
  byTrack?: Record<string, TrackAggregate>;
}

interface PreferenceProfile {
  genreScores: Record<string, number>;
  leadingGenre: string;
  apiCoverage: number;
  updatedAt: number;
}

type ThemePreference = 'dark' | 'light' | 'system';

interface MusicVizSettings {
  trackingEnabled: boolean;
  backgroundTracking: boolean;
  playlistTracking: boolean;
  skipTracking: boolean;
  earlySkipSeconds: number;
  positionJumpSeconds: number;
  naturalEndGraceSeconds: number;
  heartbeatSeconds: 15 | 30 | 60;
  genreEnrichment: boolean;
  loadArtwork: boolean;
  retentionDays: 30 | 90 | 180 | 365;
  dashboardRefreshSeconds: 10 | 30 | 60;
  defaultRange: RangeDays;
  theme: ThemePreference;
  animations: boolean;
  compactRows: boolean;
  showAlbumDetails: boolean;
}

interface MusicVizState {
  tracks: Record<string, Track>;
  daily: Record<string, DailyEntry>;
  playlists: Record<string, PlaylistSnapshot>;
  preferences: PreferenceProfile;
  settings: MusicVizSettings;
  currentSession: CurrentSession | null;
  lastUpdated: number;
  totalPlays: number;
  totalListenTime: number;
  totalSkips: number;
}

type RangeDays = 7 | 30 | 90 | 365;
type View = 'overview' | 'playlists' | 'track';
type SortKey = 'lastPlayedAt' | 'title' | 'genre' | 'plays' | 'listenTime' | 'completion' | 'skips';
type SortDirection = 'asc' | 'desc';
type PlayerCommand = 'PREVIOUS' | 'PLAY_PAUSE' | 'NEXT';
type IconType = ComponentType<LucideProps>;

interface TrackRow {
  track: Track;
  metrics: TrackAggregate;
  completion: number;
  present: boolean;
}

function createEmptyState(): MusicVizState {
  return {
    tracks: {},
    daily: {},
    playlists: {},
    preferences: { genreScores: {}, leadingGenre: 'Unknown', apiCoverage: 0, updatedAt: 0 },
    settings: { ...DEFAULT_SETTINGS },
    currentSession: null,
    lastUpdated: 0,
    totalPlays: 0,
    totalListenTime: 0,
    totalSkips: 0,
  };
}

function isRealPlaylistId(id: string): boolean {
  return /^PL[\w-]+$/i.test(id);
}

function localDayKey(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateRange(days: number): string[] {
  return Array.from({ length: days }, (_, index) =>
    localDayKey(Date.now() - (days - index - 1) * DAY_MS));
}

function normalizeState(value: unknown): MusicVizState {
  const empty = createEmptyState();
  if (!value || typeof value !== 'object') return empty;
  const source = value as Partial<MusicVizState>;
  return {
    ...empty,
    ...source,
    tracks: source.tracks ?? {},
    daily: source.daily ?? {},
    playlists: source.playlists ?? {},
    preferences: source.preferences ?? empty.preferences,
    settings: { ...DEFAULT_SETTINGS, ...(source.settings ?? {}) },
    currentSession: source.currentSession ?? null,
    totalPlays: Number(source.totalPlays) || 0,
    totalListenTime: Number(source.totalListenTime) || 0,
    totalSkips: Number(source.totalSkips) || 0,
    lastUpdated: Number(source.lastUpdated) || 0,
  };
}

/** Deterministic demo data is used only outside an extension context. */
function seedDemoState(): MusicVizState {
  const catalogue = [
    ['Velvet Static', 'Luna Harbour', 'Signals After Dark', 'Electronic', 224],
    ['June on the Metro', 'Milo Park', 'Postcards Home', 'Indie', 198],
    ['Neon Weather', 'Avery Sloane', 'Soft Collision', 'Pop', 207],
    ['Borrowed Light', 'Glass County', 'Northbound', 'Alternative', 246],
    ['Palm Reader', 'Sol Avenue', 'Heat Maps', 'R&B', 231],
    ['Night Bus 04', 'Kite Theory', 'Transit Lines', 'House', 318],
    ['Paper Satellites', 'The Side Streets', 'Small Revolutions', 'Rock', 263],
    ['Low Tide', 'Mara Vale', 'Blue Hour', 'Soul', 242],
    ['No Signal', 'Eastline', 'Concrete Bloom', 'Hip-Hop', 176],
    ['Cerca del Sol', 'Isla Norte', 'Días Largos', 'Latin', 214],
    ['Half Awake', 'Sunday Cinema', 'Matinee', 'Pop', 189],
    ['Afterimage', 'Polar Youth', 'Violet Rooms', 'Electronic', 271],
    ['City of Echoes', 'Rowan Grey', 'Open Late', 'Alternative', 238],
    ['Corner Store', 'Niko James', 'Local Time', 'Hip-Hop', 203],
    ['Silver Lining Club', 'Fable Coast', 'Weatherproof', 'Indie', 225],
    ['Redline Heart', 'Common Fires', 'Voltage', 'Rock', 252],
    ['Easy Motion', 'Aya Rivers', 'Close Enough', 'R&B', 218],
    ['Terracotta', 'Cielo Rosa', 'Casa Abierta', 'Latin', 234],
    ['Sunday Best', 'The Marigolds', 'Good Company', 'Soul', 205],
    ['Unlisted Number', 'Mono Lake', 'Unknown Caller', 'Unknown', 194],
  ] as const;

  const now = Date.now();
  const tracks: Record<string, Track> = {};
  catalogue.forEach(([title, artist, album, genre, duration], index) => {
    const id = `demo-${index + 1}`;
    tracks[id] = {
      id, title, artist, album, genre, duration,
      addedAt: now - (55 - index) * DAY_MS,
      plays: 0,
      totalListenTime: 0,
      skips: 0,
      sessionCount: 0,
      totalCompletion: 0,
      completedSessions: 0,
      lastCompletion: 0,
      firstPlayedAt: now - (40 - (index % 9)) * DAY_MS,
      lastPlayedAt: now - (index % 8) * DAY_MS,
    };
  });

  const daily: Record<string, DailyEntry> = {};
  dateRange(30).forEach((date, dayIndex) => {
    const entry: DailyEntry = { date, plays: 0, listenTime: 0, skips: 0, uniqueTracks: 0, byTrack: {} };
    Object.values(tracks).forEach((track, trackIndex) => {
      if ((trackIndex * 7 + dayIndex * 3) % 11 > 4) return;
      const plays = 1 + ((trackIndex + dayIndex) % 3 === 0 ? 1 : 0);
      const skips = (trackIndex * 3 + dayIndex) % 13 === 0 ? 1 : 0;
      const listenTime = Math.round(plays * track.duration * (0.58 + ((trackIndex + dayIndex) % 5) * 0.08));
      const sessions = plays + skips;
      const completion = sessions ? Math.min(1, listenTime / (sessions * track.duration)) : 0;
      const completionTotal = completion * sessions;
      entry.byTrack![track.id] = { plays, skips, listenTime, sessions, completionTotal };
      entry.plays += plays;
      entry.skips += skips;
      entry.listenTime += listenTime;
      track.plays += plays;
      track.skips += skips;
      track.totalListenTime += listenTime;
      track.sessionCount = (track.sessionCount ?? 0) + sessions;
      track.totalCompletion = (track.totalCompletion ?? 0) + completionTotal;
      track.completedSessions = (track.completedSessions ?? 0) + (completion >= 0.9 ? sessions : 0);
      track.lastCompletion = completion;
    });
    entry.uniqueTracks = Object.keys(entry.byTrack!).length;
    daily[date] = entry;
  });

  const playlistTracks = Object.values(tracks).slice(0, 12).map(({ id, title, artist, duration }) => ({ id, title, artist, duration }));
  const totalPlays = Object.values(tracks).reduce((sum, track) => sum + track.plays, 0);
  const totalListenTime = Object.values(tracks).reduce((sum, track) => sum + track.totalListenTime, 0);
  const totalSkips = Object.values(tracks).reduce((sum, track) => sum + track.skips, 0);
  const genreScores = Object.values(tracks).reduce<Record<string, number>>((scores, track) => {
    scores[track.genre] = (scores[track.genre] ?? 0) + track.totalListenTime / 60 + track.plays * 2;
    return scores;
  }, {});
  return {
    tracks,
    daily,
    playlists: {
      'demo-playlist': {
        id: 'demo-playlist',
        title: 'Late-night rotation',
        url: 'https://music.youtube.com/playlist?list=demo',
        tracks: playlistTracks,
        trackCount: playlistTracks.length,
        firstSeenAt: now - 6 * DAY_MS,
        lastSeenAt: now - 10 * 60_000,
      },
    },
    preferences: {
      genreScores,
      leadingGenre: Object.entries(genreScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Unknown',
      apiCoverage: 0,
      updatedAt: now,
    },
    settings: { ...DEFAULT_SETTINGS },
    currentSession: {
      trackId: 'demo-1',
      startedAt: now - 12 * 60_000,
      listenTime: 330,
      skipped: false,
      active: true,
      lastTickAt: now,
    },
    lastUpdated: now,
    totalPlays,
    totalListenTime,
    totalSkips,
  };
}

function hasExtensionStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function sendExtensionMessage<T>(message: unknown): Promise<T | null> {
  if (!hasExtensionStorage()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response: T) => {
        if (chrome.runtime.lastError) {
          console.warn('[MusicViz] runtime message failed:', chrome.runtime.lastError.message);
          resolve(null);
          return;
        }
        resolve(response ?? null);
      });
    } catch (error) {
      console.warn('[MusicViz] runtime context unavailable:', error);
      resolve(null);
    }
  });
}

async function loadState(): Promise<MusicVizState> {
  if (hasExtensionStorage()) {
    return new Promise((resolve) => {
      chrome.storage.local.get(STORAGE_KEY, (result) => {
        if (chrome.runtime.lastError) {
          console.warn('[MusicViz] storage read failed:', chrome.runtime.lastError.message);
          resolve(createEmptyState());
          return;
        }
        // Never seed demo data inside the extension: an empty profile is real data.
        resolve(normalizeState(result[STORAGE_KEY]));
      });
    });
  }

  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) return normalizeState(JSON.parse(cached));
  } catch (error) {
    console.warn('[MusicViz] demo cache could not be read:', error);
  }
  const seeded = seedDemoState();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function formatHours(seconds: number): string {
  if (seconds <= 0) return '0h';
  if (seconds < 3_600) return `${Math.round(seconds / 60)}m`;
  return `${(seconds / 3_600).toFixed(seconds >= 36_000 ? 0 : 1)}h`;
}

function formatLongTime(seconds: number): string {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (!hours) return `${minutes} min`;
  return `${hours}h ${minutes}m`;
}

function formatDate(timestamp: number): string {
  if (!timestamp) return 'Not yet';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(timestamp);
}

function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return 'never';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1_000));
  if (seconds < 60) return 'just now';
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)}d ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp);
}

function completionFor(track: Track, metrics: TrackAggregate): number {
  const sessions = Number(metrics.sessions) || metrics.plays + metrics.skips;
  if (!sessions) return 0;
  // v1.2 stores each session's 0–1 completion ratio as it progresses. This
  // avoids the old bug where an active session had listening time but no play
  // denominator yet, producing inflated or abruptly changing percentages.
  if (metrics.completionTracked !== false && Number.isFinite(metrics.completionTotal)) {
    return Math.max(0, Math.min(100, (Number(metrics.completionTotal) / sessions) * 100));
  }
  if (!track.duration) return 0;
  return Math.max(0, Math.min(100, (metrics.listenTime / (sessions * track.duration)) * 100));
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function KpiCard({ label, value, subline, icon: Icon, tone }: {
  label: string;
  value: string;
  subline: string;
  icon: IconType;
  tone: 'lime' | 'blue' | 'coral' | 'purple';
}) {
  return (
    <motion.article className={`kpi-card tone-${tone}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="kpi-topline"><span>{label}</span><span className="kpi-icon"><Icon size={17} /></span></div>
      <strong>{value}</strong>
      <small>{subline}</small>
    </motion.article>
  );
}

function EmptyState({ icon: Icon, title, children }: { icon: IconType; title: string; children: React.ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={22} /></span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

function SortIndicator({ active, direction }: { active: boolean; direction: SortDirection }) {
  if (!active) return <span className="sort-ghost">↕</span>;
  return direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
}

/** YouTube Music artwork with a genre-gradient fallback for old/local records. */
function Artwork({ artworkUrl, color, className, iconSize = 15 }: {
  artworkUrl?: string;
  color: string;
  className: string;
  iconSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [artworkUrl]);
  return (
    <span className={className} style={{ '--chip-color': color } as React.CSSProperties} aria-hidden="true">
      {artworkUrl && !failed
        ? <img src={artworkUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <Music2 size={iconSize} />}
    </span>
  );
}

function NowPlayingCard({ track, session, onOpen, onCommand, canControl }: {
  track: Track | null;
  session: CurrentSession | null;
  onOpen: (track: Track) => void;
  onCommand: (command: PlayerCommand) => Promise<void>;
  canControl: boolean;
}) {
  const [clock, setClock] = useState(Date.now());
  const [commandPending, setCommandPending] = useState<PlayerCommand | null>(null);

  async function command(value: PlayerCommand) {
    setCommandPending(value);
    try { await onCommand(value); }
    finally { window.setTimeout(() => setCommandPending(null), 180); }
  }
  useEffect(() => {
    if (!session?.active) return undefined;
    const interval = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(interval);
  }, [session?.active]);

  if (!track || !session) {
    return <section className="now-playing-card idle" aria-label="Nothing playing now">
      <div className="now-playing-idle-icon"><PauseCircle size={22} /></div>
      <div><span className="eyebrow">Playing now</span><h2>Nothing playing</h2><p>Start a song in YouTube Music and its live session will appear here.</p></div>
      <span className="now-playing-state">IDLE</span>
    </section>;
  }

  const pendingSeconds = session.active && session.lastTickAt
    ? Math.max(0, Math.min(90, (clock - session.lastTickAt) / 1_000))
    : 0;
  const sessionSeconds = Math.max(0, session.listenTime + pendingSeconds);
  const observedPosition = Math.max(Number(session.maxPosition) || 0, sessionSeconds);
  const displayPosition = track.duration ? Math.min(observedPosition, track.duration) : observedPosition;
  const progress = track.duration ? Math.min(100, displayPosition / track.duration * 100) : 0;
  const color = GENRE_COLORS[track.genre] ?? GENRE_COLORS.Unknown;
  const metadataLabel = track.genreSource === 'musicbrainz' ? 'MusicBrainz'
    : track.genreSource === 'deezer' ? 'Deezer'
      : track.genreLookupStatus === 'pending' ? 'Finding genre…' : 'Local genre';

  return <section className="now-playing-card" aria-label={`Playing now: ${track.title} by ${track.artist}`}>
    <Artwork artworkUrl={track.artworkUrl} color={color} className="now-playing-art" iconSize={25} />
    <div className="now-playing-main">
      <div className="now-playing-kicker"><span className="equalizer" aria-hidden="true"><i /><i /><i /></span><span>{session.active ? 'PLAYING NOW' : 'PAUSED'}</span>{session.playlistTitle && <b>{session.playlistTitle}</b>}</div>
      <h2>{track.title}</h2>
      <p>{track.artist}<span>·</span>{track.album}</p>
      <div className="now-playing-progress"><span><i style={{ width: `${progress}%` }} /></span><b>{formatLongTime(displayPosition)}{track.duration ? ` / ${formatLongTime(track.duration)}` : ''}</b></div>
    </div>
    <div className="now-playing-facts">
      <span><small>Genre</small><b>{track.genre}</b></span>
      <span><small>Metadata</small><b>{metadataLabel}</b></span>
      <span><small>All-time</small><b>{formatHours(track.totalListenTime)}</b></span>
      <span><small>Skips</small><b>{track.skips}</b></span>
    </div>
    <div className="now-playing-actions" aria-label="Playback controls">
      <div className="playback-buttons">
        <button disabled={!canControl || commandPending !== null} onClick={() => void command('PREVIOUS')} aria-label="Previous track" title="Previous track"><SkipBack size={16} /></button>
        <button className="playback-primary" disabled={!canControl || commandPending !== null} onClick={() => void command('PLAY_PAUSE')} aria-label={session.active ? 'Pause playback' : 'Resume playback'} title={session.active ? 'Pause' : 'Play'}>{session.active ? <Pause size={17} /> : <Play size={17} />}</button>
        <button disabled={!canControl || commandPending !== null} onClick={() => void command('NEXT')} aria-label="Next track" title="Next track"><SkipForward size={16} /></button>
      </div>
      <button className="now-playing-open" onClick={() => onOpen(track)} aria-label={`Open details for ${track.title}`}><span>Track details</span><ChevronRight size={16} /></button>
    </div>
  </section>;
}

function DashboardDropdown({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selected = options[selectedIndex] ?? options[0];

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  function focusOption(index: number) {
    const bounded = (index + options.length) % options.length;
    optionRefs.current[bounded]?.focus();
  }

  function openAndFocus(index = selectedIndex) {
    setOpen(true);
    window.requestAnimationFrame(() => focusOption(index));
  }

  function handleTriggerKey(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openAndFocus(event.key === 'ArrowDown' ? selectedIndex : selectedIndex - 1);
    }
  }

  function handleOptionKey(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(index + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusOption(event.key === 'Home' ? 0 : options.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>('.dashboard-select-trigger')?.focus();
    }
  }

  return <div className={`dashboard-select ${open ? 'open' : ''}`} ref={rootRef}>
    <span className="dashboard-select-label">{label}</span>
    <button
      type="button"
      className="dashboard-select-trigger"
      aria-label={`${label}: ${selected?.label ?? value}`}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listboxId}
      onClick={() => open ? setOpen(false) : openAndFocus()}
      onKeyDown={handleTriggerKey}
    ><span>{selected?.label ?? value}</span><ChevronRight size={14} aria-hidden="true" /></button>
    {open && <div className="dashboard-select-menu" id={listboxId} role="listbox" aria-label={label}>
      {options.map((option, index) => <button
        type="button"
        role="option"
        aria-selected={option.value === value}
        className={option.value === value ? 'selected' : ''}
        key={option.value}
        ref={(element) => { optionRefs.current[index] = element; }}
        onKeyDown={(event) => handleOptionKey(event, index)}
        onClick={() => { onChange(option.value); setOpen(false); }}
      ><span>{option.label}</span>{option.value === value && <Check size={14} aria-hidden="true" />}</button>)}
    </div>}
  </div>;
}

function SettingSwitch({ checked, onChange, label, disabled = false }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return <button
    type="button"
    className={`setting-switch ${checked ? 'on' : ''}`}
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
  ><span /></button>;
}

function SettingRow({ title, description, children, disabled = false }: {
  title: string;
  description: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return <div className={`setting-row ${disabled ? 'disabled' : ''}`}>
    <div><strong>{title}</strong><p>{description}</p></div>
    <div className="setting-control">{children}</div>
  </div>;
}

function SettingsView({ state, onChange, onReset, onRetryGenres, onExport, onImport, onOpenDashboard, notice }: {
  state: MusicVizState;
  onChange: (patch: Partial<MusicVizSettings>) => Promise<void>;
  onReset: () => Promise<void>;
  onRetryGenres: () => Promise<void>;
  onExport: () => void;
  onImport: (file: File) => Promise<void>;
  onOpenDashboard: () => void;
  notice: string;
}) {
  const [saving, setSaving] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const settings = state.settings;
  const storageSize = new Blob([JSON.stringify(state)]).size;
  const missingGenreCount = Object.values(state.tracks)
    .filter((track) => track.genreSource !== 'manual' && !track.metadataOverridden)
    .filter((track) => track.genreLookupStatus !== 'complete' || (track.genreSource !== 'musicbrainz' && track.genreSource !== 'deezer')).length;

  async function update(patch: Partial<MusicVizSettings>) {
    setSaving(true);
    try { await onChange(patch); }
    finally { setSaving(false); }
  }

  async function reset() {
    setResetting(true);
    try {
      await onReset();
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  }

  return <main className="settings-page">
    <header className="settings-header">
      <div className="brand-group"><div className="brand-mark" aria-hidden="true"><span /><span /><span /></div><div className="brand-copy"><strong>MusicViz</strong><small>SETTINGS &amp; PRIVACY</small></div></div>
      <div className="settings-header-copy"><span className="eyebrow">Control center</span><h1>Settings</h1><p>Fine-tune tracking accuracy, privacy, storage, and dashboard behavior.</p></div>
      <button className="action-button secondary" onClick={onOpenDashboard} aria-label="Open full dashboard" title="Open full dashboard"><ExternalLink size={16} /><span>Open full dashboard</span></button>
    </header>
    <div className="sr-only" role="status" aria-live="polite">{saving ? 'Saving settings' : notice || 'Settings saved'}</div>

    <div className="settings-content">
      <section className="settings-summary" aria-label="Stored data summary">
        <div><Music2 size={17} /><span><strong>{Object.keys(state.tracks).length}</strong><small>tracks</small></span></div>
        <div><BarChart3 size={17} /><span><strong>{Object.keys(state.daily).length}</strong><small>daily records</small></span></div>
        <div><ListVideo size={17} /><span><strong>{Object.values(state.playlists).filter((playlist) => isRealPlaylistId(playlist.id)).length}</strong><small>playlists</small></span></div>
        <div><Database size={17} /><span><strong>{storageSize < 1024 ? `${storageSize} B` : `${(storageSize / 1024).toFixed(1)} KB`}</strong><small>local storage</small></span></div>
      </section>

      <section className="settings-section panel">
        <div className="settings-section-title"><Sun size={18} /><div><h2>Appearance</h2><p>Choose how MusicViz looks and how dense the dashboard feels.</p></div></div>
        <SettingRow title="Theme" description="Use a dark, light, or operating-system matched appearance.">
          <select aria-label="Dashboard theme" value={settings.theme} onChange={(event) => void update({ theme: event.target.value as ThemePreference })}><option value="dark">Dark</option><option value="light">Light</option><option value="system">Use system</option></select>
        </SettingRow>
        <SettingRow title="Animations" description="Enable card entrances and interface transitions."><SettingSwitch label="Enable interface animations" checked={settings.animations} onChange={(value) => void update({ animations: value })} /></SettingRow>
        <SettingRow title="Compact track rows" description="Fit more listening-history rows on screen."><SettingSwitch label="Use compact track rows" checked={settings.compactRows} onChange={(value) => void update({ compactRows: value })} /></SettingRow>
        <SettingRow title="Album and artist details" description="Show the secondary album line below track names."><SettingSwitch label="Show album and artist details" checked={settings.showAlbumDetails} onChange={(value) => void update({ showAlbumDetails: value })} /></SettingRow>
      </section>

      <section className="settings-section panel">
        <div className="settings-section-title"><Radio size={18} /><div><h2>Tracking &amp; accuracy</h2><p>Control session timing and how MusicViz recognizes skips.</p></div></div>
        <SettingRow title="Listening tracking" description="Master switch for recording new YouTube Music sessions."><SettingSwitch label="Enable listening tracking" checked={settings.trackingEnabled} onChange={(value) => void update({ trackingEnabled: value })} /></SettingRow>
        <SettingRow disabled={!settings.trackingEnabled} title="Background listening" description="Continue timing while the tab is hidden or the browser is minimized."><SettingSwitch disabled={!settings.trackingEnabled} label="Track background listening" checked={settings.backgroundTracking} onChange={(value) => void update({ backgroundTracking: value })} /></SettingRow>
        <SettingRow disabled={!settings.trackingEnabled} title="Playlist attribution" description="Assign time, plays, and skips to the playlist that produced them."><SettingSwitch disabled={!settings.trackingEnabled} label="Track playlist context" checked={settings.playlistTracking} onChange={(value) => void update({ playlistTracking: value })} /></SettingRow>
        <SettingRow disabled={!settings.trackingEnabled} title="Skip detection" description="Record early changes, Next-button presses, and large position jumps."><SettingSwitch disabled={!settings.trackingEnabled} label="Enable skip detection" checked={settings.skipTracking} onChange={(value) => void update({ skipTracking: value })} /></SettingRow>
        <SettingRow disabled={!settings.skipTracking || !settings.trackingEnabled} title="Early-skip window" description="Changing tracks before this point counts as an early skip."><select disabled={!settings.skipTracking || !settings.trackingEnabled} aria-label="Early skip threshold" value={settings.earlySkipSeconds} onChange={(event) => void update({ earlySkipSeconds: Number(event.target.value) })}>{[10, 20, 30, 45, 60].map((value) => <option value={value} key={value}>{value} seconds</option>)}</select></SettingRow>
        <SettingRow disabled={!settings.skipTracking || !settings.trackingEnabled} title="Position-jump threshold" description="A backward jump larger than this can be recorded as a skip."><select disabled={!settings.skipTracking || !settings.trackingEnabled} aria-label="Position jump threshold" value={settings.positionJumpSeconds} onChange={(event) => void update({ positionJumpSeconds: Number(event.target.value) })}>{[10, 15, 20, 30].map((value) => <option value={value} key={value}>{value} seconds</option>)}</select></SettingRow>
        <SettingRow disabled={!settings.skipTracking || !settings.trackingEnabled} title="Natural-end grace" description="Never count a reset inside the final seconds as a skip."><select disabled={!settings.skipTracking || !settings.trackingEnabled} aria-label="Natural end grace period" value={settings.naturalEndGraceSeconds} onChange={(event) => void update({ naturalEndGraceSeconds: Number(event.target.value) })}>{[3, 5, 8, 10].map((value) => <option value={value} key={value}>{value} seconds</option>)}</select></SettingRow>
        <SettingRow disabled={!settings.trackingEnabled} title="Playback heartbeat" description="Shorter intervals update faster; longer intervals write less often."><select disabled={!settings.trackingEnabled} aria-label="Playback heartbeat interval" value={settings.heartbeatSeconds} onChange={(event) => void update({ heartbeatSeconds: Number(event.target.value) as 15 | 30 | 60 })}><option value={15}>15 seconds</option><option value={30}>30 seconds</option><option value={60}>60 seconds</option></select></SettingRow>
      </section>

      <section className="settings-section panel">
        <div className="settings-section-title"><Shield size={18} /><div><h2>Metadata &amp; privacy</h2><p>Choose which optional external metadata MusicViz may request.</p></div></div>
        <SettingRow title="Online genre enrichment" description="Try MusicBrainz first and Deezer as a fallback, then cache the public genre metadata locally."><SettingSwitch label="Enable online genre enrichment" checked={settings.genreEnrichment} onChange={(value) => void update({ genreEnrichment: value })} /></SettingRow>
        <SettingRow disabled={!settings.genreEnrichment || missingGenreCount === 0} title="Retry missing genres" description={`${missingGenreCount} track${missingGenreCount === 1 ? '' : 's'} still use a local estimate or had a failed lookup.`}><button className="settings-secondary-button" disabled={!settings.genreEnrichment || missingGenreCount === 0} onClick={() => void onRetryGenres()}><RefreshCw size={15} /> Retry missing</button></SettingRow>
        <SettingRow title="YouTube Music artwork" description="Capture and display thumbnail URLs already rendered by YouTube Music."><SettingSwitch label="Load YouTube Music artwork" checked={settings.loadArtwork} onChange={(value) => void update({ loadArtwork: value })} /></SettingRow>
      </section>

      <section className="settings-section panel">
        <div className="settings-section-title"><SlidersHorizontal size={18} /><div><h2>Data &amp; dashboard</h2><p>Manage retention, defaults, refresh speed, and portable backups.</p></div></div>
        <SettingRow title="History retention" description="Automatically prune daily aggregates older than this period."><select aria-label="History retention" value={settings.retentionDays} onChange={(event) => void update({ retentionDays: Number(event.target.value) as 30 | 90 | 180 | 365 })}><option value={30}>30 days</option><option value={90}>90 days</option><option value={180}>180 days</option><option value={365}>365 days</option></select></SettingRow>
        <SettingRow title="Default dashboard range" description="Range selected when MusicViz opens a new dashboard session."><select aria-label="Default dashboard range" value={settings.defaultRange} onChange={(event) => void update({ defaultRange: Number(event.target.value) as RangeDays })}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option></select></SettingRow>
        <SettingRow title="Dashboard refresh" description="Fallback refresh interval; storage changes still appear immediately."><select aria-label="Dashboard refresh interval" value={settings.dashboardRefreshSeconds} onChange={(event) => void update({ dashboardRefreshSeconds: Number(event.target.value) as 10 | 30 | 60 })}><option value={10}>Every 10 seconds</option><option value={30}>Every 30 seconds</option><option value={60}>Every minute</option></select></SettingRow>
        <SettingRow title="Import or export MusicViz data" description="Move tracks, playlists, daily history, preferences, and settings between browsers."><div className="data-transfer-buttons"><button className="settings-secondary-button" onClick={() => importInputRef.current?.click()}><Upload size={15} /> Import JSON</button><button className="settings-secondary-button" onClick={onExport}><Download size={15} /> Export JSON</button><input ref={importInputRef} className="sr-only" type="file" accept="application/json,.json" aria-label="Import MusicViz JSON backup" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onImport(file).catch(() => undefined).finally(() => { event.target.value = ''; }); }} /></div></SettingRow>
      </section>

      <section className="danger-zone" aria-labelledby="danger-title">
        <div className="danger-copy"><span><Trash2 size={19} /></span><div><h2 id="danger-title">Reset listening data</h2><p>Permanently delete tracks, sessions, playlists, daily aggregates, and preferences. Your settings will be kept.</p></div></div>
        {!confirmReset ? <button className="danger-button" onClick={() => setConfirmReset(true)}><Trash2 size={16} /> Reset data</button> : <div className="danger-confirm" role="alert"><p>This cannot be undone. Export a backup first if you may need this data later.</p><div><button className="settings-secondary-button" onClick={() => setConfirmReset(false)}>Cancel</button><button className="danger-button solid" disabled={resetting} onClick={() => void reset()}>{resetting ? 'Deleting…' : 'Delete everything'}</button></div></div>}
      </section>
    </div>
  </main>;
}

export default function App() {
  const pageMode = new URLSearchParams(window.location.search).get('mode');
  const isFullDashboard = pageMode === 'full';
  const isSettingsPage = pageMode === 'settings';
  const settingsApplied = useRef(false);
  const [state, setState] = useState<MusicVizState>(createEmptyState);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [range, setRange] = useState<RangeDays>(30);
  const [genre, setGenre] = useState('All genres');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>('lastPlayedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('musicviz_theme') === 'light' ? 'light' : 'dark');
  const [view, setView] = useState<View>('overview');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [fallbackTrack, setFallbackTrack] = useState<Track | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [trackReturnView, setTrackReturnView] = useState<'overview' | 'playlists'>('overview');
  const [notice, setNotice] = useState('');

  const announce = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 2_500);
  }, []);

  const saveSettings = useCallback(async (patch: Partial<MusicVizSettings>) => {
    const nextSettings = { ...state.settings, ...patch };
    if (hasExtensionStorage()) {
      const response = await sendExtensionMessage<{ ok: boolean; state?: MusicVizState; error?: string }>({
        type: 'UPDATE_SETTINGS',
        payload: patch,
      });
      if (response?.state) setState(normalizeState(response.state));
      else if (!response?.ok) announce(response?.error || 'Could not save settings');
    } else {
      const nextState = { ...state, settings: nextSettings, lastUpdated: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      setState(nextState);
    }
  }, [announce, state]);

  const retryGenreLookup = useCallback(async (trackId: string) => {
    if (!hasExtensionStorage()) {
      announce('Genre retries are available in the installed extension');
      return;
    }
    const response = await sendExtensionMessage<{ ok: boolean; state?: MusicVizState; queued?: boolean; error?: string }>({
      type: 'RETRY_GENRE',
      payload: { trackId },
    });
    if (response?.state) setState(normalizeState(response.state));
    announce(response?.queued ? 'Genre lookup queued using MusicBrainz and Deezer' : response?.error || 'Could not retry genre lookup');
  }, [announce]);

  const saveMetadataOverride = useCallback(async (trackId: string, values: { title: string; artist: string; genre: string }) => {
    if (hasExtensionStorage()) {
      const response = await sendExtensionMessage<{ ok: boolean; saved?: boolean; state?: MusicVizState; error?: string }>({
        type: 'OVERRIDE_METADATA',
        payload: { trackId, ...values },
      });
      if (!response?.saved || !response.state) throw new Error(response?.error || 'Could not save metadata');
      setState(normalizeState(response.state));
    } else {
      const track = state.tracks[trackId];
      if (!track) throw new Error('Track not found');
      const updated: Track = { ...track, ...values, genreSource: 'manual', genreLookupStatus: 'manual', metadataOverridden: true, genres: [values.genre.toLowerCase()] };
      const nextState = { ...state, tracks: { ...state.tracks, [trackId]: updated }, lastUpdated: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      setState(nextState);
    }
    announce('Track metadata override saved');
  }, [announce, state]);

  const retryMissingGenres = useCallback(async () => {
    if (!hasExtensionStorage()) {
      announce('Bulk genre retries are available in the installed extension');
      return;
    }
    const response = await sendExtensionMessage<{ ok: boolean; state?: MusicVizState; count?: number; error?: string }>({ type: 'BULK_RETRY_GENRES' });
    if (response?.state) setState(normalizeState(response.state));
    announce(response?.count ? `Queued ${response.count} missing genre lookup${response.count === 1 ? '' : 's'}` : response?.error || 'No missing genres to retry');
  }, [announce]);

  const resetListeningData = useCallback(async () => {
    if (hasExtensionStorage()) {
      const response = await sendExtensionMessage<{ ok: boolean; state?: MusicVizState; error?: string }>({ type: 'RESET_DATA' });
      if (response?.state) setState(normalizeState(response.state));
      else if (!response?.ok) throw new Error(response?.error || 'Reset failed');
    } else {
      const clean = createEmptyState();
      clean.settings = { ...state.settings };
      clean.lastUpdated = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      setState(clean);
    }
    announce('Listening history and playlist analytics were reset');
  }, [announce, state.settings]);

  const refresh = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      setState(await loadState());
      if (showSpinner) announce('Dashboard refreshed');
    } finally {
      setLoading(false);
      if (showSpinner) window.setTimeout(() => setRefreshing(false), 250);
    }
  }, [announce]);

  useEffect(() => {
    void refresh();
    if (!hasExtensionStorage()) return undefined;

    // Storage events make open dashboard/settings tabs update immediately.
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
        setState(normalizeState(changes[STORAGE_KEY].newValue));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [refresh]);

  useEffect(() => {
    const interval = window.setInterval(
      () => void refresh(),
      Math.max(10, state.settings.dashboardRefreshSeconds) * 1_000,
    );
    return () => clearInterval(interval);
  }, [refresh, state.settings.dashboardRefreshSeconds]);

  useEffect(() => {
    const preference = state.settings.theme;
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    const effective = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
    setTheme(effective);
    document.documentElement.classList.toggle('reduce-animations', !state.settings.animations);
    document.documentElement.classList.toggle('compact-rows', state.settings.compactRows);
    document.documentElement.classList.toggle('hide-album-details', !state.settings.showAlbumDetails);
    document.documentElement.classList.toggle('hide-artwork', !state.settings.loadArtwork);
    if (!settingsApplied.current && !loading) {
      setRange(state.settings.defaultRange);
      settingsApplied.current = true;
    }
  }, [loading, state.settings]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
    localStorage.setItem('musicviz_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (state.settings.theme !== 'system' || !window.matchMedia) return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setTheme(media.matches ? 'dark' : 'light');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [state.settings.theme]);

  useEffect(() => setPage(1), [search, genre, range]);

  const genres = useMemo(() => [
    'All genres',
    ...Array.from(new Set(Object.values(state.tracks).map((track) => track.genre || 'Unknown'))).sort(),
  ], [state.tracks]);

  const days = useMemo(() => dateRange(range), [range]);
  const rangeStart = days[0];

  const rows = useMemo<TrackRow[]>(() => {
    const aggregate = new Map<string, TrackAggregate>();
    const present = new Set<string>();
    days.forEach((date) => {
      const day = state.daily[date];
      Object.entries(day?.byTrack ?? {}).forEach(([id, metrics]) => {
        present.add(id);
        const current = aggregate.get(id) ?? {
          plays: 0,
          listenTime: 0,
          skips: 0,
          sessions: 0,
          completionTotal: 0,
          completionTracked: false,
        };
        current.plays += Number(metrics.plays) || 0;
        current.listenTime += Number(metrics.listenTime) || 0;
        current.skips += Number(metrics.skips) || 0;
        current.sessions = (current.sessions ?? 0) + (Number(metrics.sessions) || metrics.plays + metrics.skips);
        if (Number.isFinite(metrics.completionTotal)) {
          current.completionTotal = (current.completionTotal ?? 0) + Number(metrics.completionTotal);
          current.completionTracked = true;
        }
        aggregate.set(id, current);
      });
    });

    return Object.values(state.tracks).map((track) => {
      let metrics = aggregate.get(track.id) ?? {
        plays: 0,
        listenTime: 0,
        skips: 0,
        sessions: 0,
        completionTotal: 0,
        completionTracked: false,
      };
      let isPresent = present.has(track.id);
      // Backward compatibility for v1 entries recorded before daily.byTrack.
      if (!isPresent && localDayKey(track.lastPlayedAt) >= rangeStart &&
          !Object.values(state.daily).some((day) => day.byTrack?.[track.id])) {
        metrics = {
          plays: track.plays,
          listenTime: track.totalListenTime,
          skips: track.skips,
          sessions: track.sessionCount ?? track.plays + track.skips,
          completionTotal: track.totalCompletion,
        };
        isPresent = true;
      }
      return { track, metrics, completion: completionFor(track, metrics), present: isPresent };
    }).filter((row) => row.present && (genre === 'All genres' || row.track.genre === genre));
  }, [days, genre, rangeStart, state.daily, state.tracks]);

  const lineData = useMemo(() => days.map((date) => {
    const daily = state.daily[date];
    let plays = 0;
    let listenTime = 0;
    if (genre === 'All genres') {
      plays = daily?.plays ?? 0;
      listenTime = daily?.listenTime ?? 0;
    } else {
      Object.entries(daily?.byTrack ?? {}).forEach(([id, metrics]) => {
        if (state.tracks[id]?.genre === genre) {
          plays += metrics.plays;
          listenTime += metrics.listenTime;
        }
      });
    }
    return {
      date,
      label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`)),
      plays,
      minutes: Math.round(listenTime / 60),
      listenTime,
    };
  }), [days, genre, state.daily, state.tracks]);

  const kpis = useMemo(() => {
    const plays = lineData.reduce((sum, day) => sum + day.plays, 0);
    const listenTime = lineData.reduce((sum, day) => sum + day.listenTime, 0);
    const skips = rows.reduce((sum, row) => sum + row.metrics.skips, 0);
    const sessions = plays + skips;
    return { plays, listenTime, skips, skipRate: sessions ? (skips / sessions) * 100 : 0, unique: rows.length };
  }, [lineData, rows]);

  const genreData = useMemo(() => {
    const buckets = new Map<string, number>();
    rows.forEach(({ track, metrics }) => {
      const weight = metrics.plays || Math.max(1, Math.round(metrics.listenTime / Math.max(track.duration, 1)));
      buckets.set(track.genre || 'Unknown', (buckets.get(track.genre || 'Unknown') ?? 0) + weight);
    });
    return Array.from(buckets, ([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [rows]);

  const artistData = useMemo(() => {
    const artists = new Map<string, number>();
    rows.forEach(({ track, metrics }) => artists.set(track.artist, (artists.get(track.artist) ?? 0) + metrics.plays));
    return Array.from(artists, ([artist, plays]) => ({ artist, plays }))
      .sort((a, b) => b.plays - a.plays).slice(0, 8);
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = rows.filter(({ track }) => !query ||
      `${track.title} ${track.artist} ${track.album} ${track.genre}`.toLowerCase().includes(query));
    return list.sort((a, b) => {
      const aValue = sortKey === 'lastPlayedAt' ? a.track.lastPlayedAt
        : sortKey === 'title' ? a.track.title.toLowerCase()
          : sortKey === 'genre' ? a.track.genre.toLowerCase()
            : sortKey === 'completion' ? a.completion
              : a.metrics[sortKey];
      const bValue = sortKey === 'lastPlayedAt' ? b.track.lastPlayedAt
        : sortKey === 'title' ? b.track.title.toLowerCase()
          : sortKey === 'genre' ? b.track.genre.toLowerCase()
            : sortKey === 'completion' ? b.completion
              : b.metrics[sortKey];
      const comparison = typeof aValue === 'string'
        ? aValue.localeCompare(String(bValue))
        : Number(aValue) - Number(bValue);
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [rows, search, sortDirection, sortKey]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pageRows = filteredRows.slice((Math.min(page, totalPages) - 1) * PAGE_SIZE, Math.min(page, totalPages) * PAGE_SIZE);
  const isLive = Boolean(state.currentSession?.active && Date.now() - state.lastUpdated < 75_000);
  const selectedTrack = (selectedTrackId && state.tracks[selectedTrackId]) || fallbackTrack;
  const currentTrack = state.currentSession ? state.tracks[state.currentSession.trackId] ?? null : null;
  const selectedPlaylist = selectedPlaylistId ? state.playlists[selectedPlaylistId] : null;
  const topGenre = genreData[0]?.name ?? 'No data';

  function changeSort(next: SortKey) {
    if (sortKey === next) setSortDirection((current) => current === 'asc' ? 'desc' : 'asc');
    else {
      setSortKey(next);
      setSortDirection(next === 'title' || next === 'genre' ? 'asc' : 'desc');
    }
  }

  function openTrack(track: Track, returnTo: 'overview' | 'playlists' = 'overview') {
    setSelectedTrackId(track.id);
    setFallbackTrack(track);
    setTrackReturnView(returnTo);
    setView('track');
  }

  function closeTrack() {
    setView(trackReturnView);
    setSelectedTrackId(null);
    setFallbackTrack(null);
  }

  function openPlaylistTrack(item: PlaylistTrack) {
    const known = state.tracks[item.id];
    openTrack(known ?? {
      ...item,
      album: selectedPlaylist?.title ?? 'Playlist discovery',
      genre: 'Unknown',
      addedAt: selectedPlaylist?.firstSeenAt ?? Date.now(),
      firstPlayedAt: 0,
      lastPlayedAt: 0,
      plays: 0,
      skips: 0,
      totalListenTime: 0,
    }, 'playlists');
  }

  function openFullDashboard() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL && chrome.tabs?.create) {
      void chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?mode=full') });
      announce('Opened the full dashboard in a new tab');
    } else {
      window.location.assign('./?mode=full');
    }
  }

  function openSettings() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL && chrome.tabs?.create) {
      void chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?mode=settings') });
      announce('Opened MusicViz settings in a new tab');
    } else {
      window.location.assign('./?mode=settings');
    }
  }

  async function sendPlayerCommand(command: PlayerCommand) {
    if (!hasExtensionStorage()) {
      announce('Playback controls are available in the installed extension');
      return;
    }
    const response = await sendExtensionMessage<{ ok: boolean; delivered?: boolean; error?: string }>({
      type: 'PLAYER_COMMAND',
      payload: { command },
    });
    if (!response?.delivered) announce(response?.error || 'Open YouTube Music to use playback controls');
  }

  function exportRawData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `musicviz-backup-${localDayKey()}.json`;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    announce('Exported a complete MusicViz JSON backup');
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 1_000);
  }

  async function importRawData(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!parsed || typeof parsed !== 'object' || !(parsed as Partial<MusicVizState>).tracks || !(parsed as Partial<MusicVizState>).daily) {
        throw new Error('This is not a valid MusicViz backup');
      }
      if (hasExtensionStorage()) {
        const response = await sendExtensionMessage<{ ok: boolean; imported?: boolean; state?: MusicVizState; error?: string }>({
          type: 'IMPORT_DATA',
          payload: { data: parsed },
        });
        if (!response?.imported || !response.state) throw new Error(response?.error || 'Import failed');
        setState(normalizeState(response.state));
      } else {
        const imported = normalizeState(parsed);
        imported.currentSession = null;
        imported.lastUpdated = Date.now();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(imported));
        setState(imported);
      }
      announce(`Imported MusicViz data from ${file.name}`);
    } catch (error) {
      announce(error instanceof Error ? error.message : 'Could not import this backup');
      throw error;
    }
  }

  function exportCsv() {
    const header = ['Track', 'Artist', 'Album', 'Genre', `Plays (${range}d)`, 'Minutes listened', 'Completion %', 'Skips'];
    const lines = filteredRows.map(({ track, metrics, completion }) => [
      track.title, track.artist, track.album, track.genre, metrics.plays,
      (metrics.listenTime / 60).toFixed(1), completion.toFixed(1), metrics.skips,
    ]);
    const csv = [header, ...lines].map((line) => line.map(escapeCsv).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `musicviz-${localDayKey()}-${range}d.csv`;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    announce(`Exported ${filteredRows.length} filtered track${filteredRows.length === 1 ? '' : 's'} to CSV`);
    window.setTimeout(() => {
      anchor.remove();
      URL.revokeObjectURL(url);
    }, 1_000);
  }

  const tooltipStyle = {
    background: 'var(--tooltip-bg)',
    border: '1px solid var(--border-strong)',
    borderRadius: 10,
    color: 'var(--text)',
    fontSize: 12,
    boxShadow: 'var(--shadow)',
  };

  if (loading) {
    return <main className="app-shell loading-screen" role="status" aria-live="polite"><div className="loader-mark" aria-hidden="true"><Music2 size={24} /></div><p>Reading your listening history…</p></main>;
  }

  if (isSettingsPage) {
    return <SettingsView
      state={state}
      onChange={saveSettings}
      onReset={resetListeningData}
      onRetryGenres={retryMissingGenres}
      onExport={exportRawData}
      onImport={importRawData}
      onOpenDashboard={() => window.location.assign(hasExtensionStorage() ? './popup.html?mode=full' : './?mode=full')}
      notice={notice}
    />;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
          <div className="brand-copy"><strong>MusicViz</strong><small>YOUTUBE MUSIC INTELLIGENCE</small></div>
        </div>

        {view === 'overview' ? <div className="filter-group" aria-label="Overview filters">
          <DashboardDropdown label="Range" value={String(range)} onChange={(next) => setRange(Number(next) as RangeDays)} options={[
            { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '365 days' },
          ]} />
          <DashboardDropdown label="Genre" value={genre} onChange={setGenre} options={genres.map((item) => ({ value: item, label: item }))} />
        </div> : <div className="context-label" aria-label="Current section">
          {view === 'playlists' ? <ListVideo size={15} /> : <Music2 size={15} />}
          <span>{view === 'playlists' ? 'Playlist analysis' : 'Track detail'}</span>
        </div>}

        <div className="header-actions">
          <span className={`status-badge ${isLive ? 'live' : ''}`} role="status" aria-live="polite" aria-label={isLive ? 'MusicViz is recording playback' : 'MusicViz is idle'} title={isLive ? 'Recording YouTube Music playback' : 'MusicViz is idle'}><i aria-hidden="true" /> <span>{isLive ? 'Recording' : 'Idle'}</span></span>
          <button className="icon-button" onClick={() => void refresh(true)} aria-label="Refresh analytics" title="Refresh analytics">
            <RefreshCw size={17} className={refreshing ? 'spin' : ''} />
          </button>
          <button className="icon-button" onClick={openSettings} aria-label="Open MusicViz settings in a new tab" title="Open settings">
            <Settings size={17} />
          </button>
          {hasExtensionStorage() ? (!isFullDashboard && (
            <button className="action-button" onClick={openFullDashboard} aria-label="Open full-width dashboard in a new tab" title="Open full-width dashboard"><Maximize2 size={16} /><span>Full dashboard</span></button>
          )) : (
            <a className="action-button" href="./musicviz-extension.zip" download aria-label="Download MusicViz extension" title="Download MusicViz extension"><Download size={16} /><span>Install extension</span></a>
          )}
          <button className="action-button secondary" onClick={exportCsv} aria-label="Export filtered tracks as CSV" title="Export filtered tracks as CSV"><FileDown size={16} /><span>Export CSV</span></button>
        </div>
      </header>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{notice}</div>

      <nav className="view-tabs" aria-label="Dashboard sections">
        <button className={view === 'overview' ? 'active' : ''} aria-current={view === 'overview' ? 'page' : undefined} onClick={() => setView('overview')}><BarChart3 size={15} /> Overview</button>
        <button className={view === 'playlists' ? 'active' : ''} aria-current={view === 'playlists' ? 'page' : undefined} onClick={() => setView('playlists')}><ListVideo size={15} /> Playlist insights <b aria-label={`${Object.values(state.playlists).filter((playlist) => isRealPlaylistId(playlist.id)).length} scanned playlists`}>{Object.values(state.playlists).filter((playlist) => isRealPlaylistId(playlist.id)).length}</b></button>
        {selectedTrack && <div className={`track-tab-group ${view === 'track' ? 'active' : ''}`}>
          <button className="track-tab" aria-current={view === 'track' ? 'page' : undefined} onClick={() => setView('track')}><Music2 size={15} /> <span>{selectedTrack.title}</span></button>
          <button className="track-tab-close" onClick={closeTrack} aria-label={`Close ${selectedTrack.title} track tab`} title="Close track tab"><X size={13} /></button>
        </div>}
        <div className="privacy-note"><span aria-hidden="true" /> Local stats</div>
      </nav>

      {view === 'overview' && (
        <div className="view-content">
          <NowPlayingCard track={currentTrack} session={state.currentSession} onOpen={(track) => openTrack(track, 'overview')} onCommand={sendPlayerCommand} canControl={hasExtensionStorage()} />
          <section className="section-heading">
            <div><span className="eyebrow">Listening pulse</span><h1>Your sound, measured.</h1></div>
            <p>{range}-day view · {genre === 'All genres' ? 'every genre' : genre}</p>
          </section>

          <section className="kpi-grid" aria-label="Listening summary">
            <KpiCard label="Total plays" value={kpis.plays.toLocaleString()} subline={`${state.totalPlays.toLocaleString()} all time`} icon={Play} tone="lime" />
            <KpiCard label="Listening time" value={formatHours(kpis.listenTime)} subline={`${formatHours(state.totalListenTime)} all time`} icon={Headphones} tone="blue" />
            <KpiCard label="Skip rate" value={`${kpis.skipRate.toFixed(1)}%`} subline={`${state.totalSkips.toLocaleString()} skips all time`} icon={SkipForward} tone="coral" />
            <KpiCard label="Unique tracks" value={kpis.unique.toLocaleString()} subline={`${Object.keys(state.tracks).length} in your library`} icon={Music2} tone="purple" />
          </section>

          <section className="chart-grid">
            <article className="panel trend-panel">
              <div className="panel-heading"><div><span className="eyebrow">Momentum</span><h2>Listening activity</h2></div><div className="legend"><span className="lime-dot">Plays</span><span className="purple-dot">Minutes</span></div></div>
              <p className="sr-only">Over this {range}-day period you recorded {kpis.plays} plays and {formatLongTime(kpis.listenTime)} of listening.</p>
              {lineData.some((item) => item.plays || item.minutes) ? (
                <div className="chart-wrap trend-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={lineData} accessibilityLayer aria-label={`Daily plays and listening minutes over ${range} days`} margin={{ top: 12, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-2)', fontSize: 10 }} minTickGap={36} />
                  <YAxis yAxisId="left" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-2)', fontSize: 10 }} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" hide />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: 'var(--border-strong)' }} />
                  <Line yAxisId="left" type="monotone" dataKey="plays" stroke="var(--lime)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                  <Line yAxisId="right" type="monotone" dataKey="minutes" stroke="var(--purple)" strokeWidth={2} dot={false} />
                </LineChart></ResponsiveContainer></div>
              ) : <EmptyState icon={Activity} title="No activity in this range">Play something on YouTube Music and your trend will appear here.</EmptyState>}
            </article>

            <article className="panel genre-panel">
              <div className="panel-heading"><div><span className="eyebrow">Taste map</span><h2>Genre mix</h2></div><small>{Math.round(state.preferences.apiCoverage * 100)}% API MATCHED</small></div>
              <p className="sr-only">Your leading genre in this view is {topGenre}. {Math.round(state.preferences.apiCoverage * 100)} percent of library tracks have API genre metadata.</p>
              {genreData.length ? <div className="donut-layout"><div className="donut-wrap"><ResponsiveContainer width="100%" height="100%"><PieChart accessibilityLayer aria-label={`Genre distribution; leading genre is ${topGenre}`}><Pie data={genreData} dataKey="value" nameKey="name" innerRadius="67%" outerRadius="92%" paddingAngle={2} stroke="none" style={{ cursor: 'pointer' }} onClick={(entry) => { if (entry?.name) setGenre(String(entry.name)); }}>
                {genreData.map((entry) => <Cell key={entry.name} fill={GENRE_COLORS[entry.name] ?? GENRE_COLORS.Unknown} />)}
              </Pie><Tooltip contentStyle={tooltipStyle} /></PieChart></ResponsiveContainer><div className="donut-center"><span>TOP GENRE</span><strong>{topGenre}</strong></div></div>
              <div className="genre-legend">{genreData.slice(0, 6).map((item) => <button type="button" aria-label={`Filter dashboard by ${item.name}`} onClick={() => setGenre(item.name)} key={item.name}><i style={{ background: GENRE_COLORS[item.name] ?? GENRE_COLORS.Unknown }} /><span>{item.name}</span><b>{Math.round(item.value / genreData.reduce((sum, value) => sum + value.value, 0) * 100)}%</b></button>)}</div></div>
              : <EmptyState icon={Sparkles} title="Your mix is waiting">Genre estimates appear as tracks are detected.</EmptyState>}
            </article>

            <article className="panel artists-panel">
              <div className="panel-heading"><div><span className="eyebrow">Heavy rotation</span><h2>Top artists</h2></div><small>BY PLAYS</small></div>
              <p className="sr-only">{artistData.length ? `${artistData[0]?.artist} is the most-played artist in this view.` : 'No artist ranking is available yet.'}</p>
              {artistData.some((item) => item.plays) ? <div className="chart-wrap artist-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={artistData} accessibilityLayer aria-label="Top eight artists ranked by plays" layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 0 }}>
                <XAxis type="number" hide /><YAxis dataKey="artist" type="category" width={110} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--surface-hover)' }} />
                <Bar dataKey="plays" fill="var(--purple)" radius={[0, 5, 5, 0]} barSize={10} />
              </BarChart></ResponsiveContainer></div> : <EmptyState icon={Headphones} title="No top artist yet">Your most-played artists will rank here.</EmptyState>}
            </article>
          </section>

          <section className="panel tracks-panel">
            <div className="table-toolbar">
              <div><span className="eyebrow">Track ledger</span><h2>Listening history</h2><small>{filteredRows.length} track{filteredRows.length === 1 ? '' : 's'} in view</small></div>
              <div className="table-tools">
                <div className="history-order"><DashboardDropdown label="Order" value={`${sortKey}:${sortDirection}`} onChange={(next) => { const [key, direction] = next.split(':') as [SortKey, SortDirection]; setSortKey(key); setSortDirection(direction); }} options={[
                  { value: 'lastPlayedAt:desc', label: 'Newest first' }, { value: 'lastPlayedAt:asc', label: 'Oldest first' }, { value: 'plays:desc', label: 'Most played' }, { value: 'plays:asc', label: 'Least played' }, { value: 'listenTime:desc', label: 'Most listened' }, { value: 'listenTime:asc', label: 'Least listened' }, { value: 'completion:desc', label: 'Highest completion' }, { value: 'completion:asc', label: 'Lowest completion' }, { value: 'skips:desc', label: 'Most skipped' }, { value: 'skips:asc', label: 'Least skipped' }, { value: 'title:asc', label: 'Title A–Z' }, { value: 'title:desc', label: 'Title Z–A' }, { value: 'genre:asc', label: 'Genre A–Z' }, { value: 'genre:desc', label: 'Genre Z–A' },
                ]} /></div>
                <div className="search-box"><Search size={15} aria-hidden="true" /><label className="sr-only" htmlFor="track-search">Search listening history</label><input id="track-search" aria-label="Search listening history" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracks, artists, albums…" />{search && <button className="search-clear" onClick={() => setSearch('')} aria-label="Clear track search" title="Clear search"><X size={14} /></button>}</div>
              </div>
            </div>
            {filteredRows.length ? <>
              <div className="table-scroll"><table><caption className="sr-only">Filtered listening history. Select a sortable column heading to change order; open a track for detailed analytics.</caption><thead><tr>
                <th className="rank-cell" scope="col">#</th>
                {([['title', 'Track'], ['genre', 'Genre'], ['plays', 'Plays'], ['listenTime', 'Time'], ['completion', 'Completion'], ['skips', 'Skips']] as [SortKey, string][]).map(([key, label]) => <th key={key} scope="col" aria-sort={sortKey === key ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'} className={key === 'title' ? 'track-column' : ''}><button onClick={() => changeSort(key)} aria-label={`Sort by ${label}${sortKey === key ? `, currently ${sortDirection === 'asc' ? 'ascending' : 'descending'}` : ''}`}>{label}<SortIndicator active={sortKey === key} direction={sortDirection} /></button></th>)}
              </tr></thead><tbody>{pageRows.map(({ track, metrics, completion }, index) => {
                const color = GENRE_COLORS[track.genre] ?? GENRE_COLORS.Unknown;
                return <tr key={track.id} onClick={() => openTrack(track, 'overview')}>
                  <td className="rank-cell">{(page - 1) * PAGE_SIZE + index + 1}</td>
                  <td className="track-cell"><button className="track-open-button" onClick={(event) => { event.stopPropagation(); openTrack(track, 'overview'); }} aria-label={`Open analytics for ${track.title} by ${track.artist}`}><Artwork artworkUrl={track.artworkUrl} color={color} className="album-chip" /><span><strong>{track.title}</strong><small title={`${track.artist} · ${track.album} · Last played ${formatDate(track.lastPlayedAt)}`}>{track.artist} · {track.album} · {formatRelativeTime(track.lastPlayedAt)}</small></span></button></td>
                  <td><span className="genre-pill" style={{ '--genre-color': color } as React.CSSProperties}>{track.genre}</span></td>
                  <td className="number-cell">{metrics.plays}</td><td className="number-cell">{formatHours(metrics.listenTime)}</td>
                  <td><div className="completion-cell"><span><i style={{ width: `${completion}%` }} /></span><b>{Math.round(completion)}%</b></div></td>
                  <td className="skip-cell">{metrics.skips}</td>
                </tr>;
              })}</tbody></table></div>
              <div className="pagination"><span aria-live="polite">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredRows.length)} of {filteredRows.length}</span><div><button disabled={page <= 1} onClick={() => setPage((current) => current - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button><span>Page {Math.min(page, totalPages)} / {totalPages}</span><button disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} aria-label="Next page"><ChevronRight size={15} /></button></div></div>
            </> : <EmptyState icon={Search} title={search ? 'No matching tracks' : 'No listening history yet'}>{search ? 'Try another artist, album, or title.' : 'Open YouTube Music, start a song, and MusicViz will begin recording locally.'}</EmptyState>}
          </section>
        </div>
      )}

      {view === 'playlists' && (
        <PlaylistView state={state} selected={selectedPlaylist} onSelect={(playlist) => setSelectedPlaylistId(playlist.id)} onBack={() => setSelectedPlaylistId(null)} onTrack={openPlaylistTrack} />
      )}

      {view === 'track' && selectedTrack && (
        <TrackView track={selectedTrack} state={state} onBack={() => setView(trackReturnView)} backLabel={trackReturnView === 'playlists' ? 'Back to playlist' : 'Back to overview'} onRetryGenre={() => void retryGenreLookup(selectedTrack.id)} onOverrideMetadata={(values) => saveMetadataOverride(selectedTrack.id, values)} tooltipStyle={tooltipStyle} />
      )}

      <footer><span>MusicViz 1.8</span><span><i /> Stats stay local · genre metadata via MusicBrainz + Deezer</span><span>Background-safe tracking</span></footer>
    </main>
  );
}

function PlaylistView({ state, selected, onSelect, onBack, onTrack }: {
  state: MusicVizState;
  selected: PlaylistSnapshot | null;
  onSelect: (playlist: PlaylistSnapshot) => void;
  onBack: () => void;
  onTrack: (track: PlaylistTrack) => void;
}) {
  const playlists = Object.values(state.playlists)
    .filter((playlist) => isRealPlaylistId(playlist.id))
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);

  if (selected) {
    const known = selected.tracks.map((item) => ({ item, track: state.tracks[item.id] })).filter((entry) => entry.track);
    const hasPlaylistMetrics = Boolean(selected.byTrack && Object.keys(selected.byTrack).length);
    const metricFor = (track: Track): TrackAggregate => hasPlaylistMetrics
      ? selected.byTrack?.[track.id] ?? { plays: 0, listenTime: 0, skips: 0 }
      : { plays: track.plays, listenTime: track.totalListenTime, skips: track.skips };
    const listened = known.filter(({ track }) => {
      const metric = metricFor(track);
      return metric.plays || metric.listenTime || metric.skips;
    });
    const totalTime = selected.totalListenTime ?? listened.reduce((sum, { track }) => sum + metricFor(track).listenTime, 0);
    const plays = selected.plays ?? listened.reduce((sum, { track }) => sum + metricFor(track).plays, 0);
    const skips = selected.skips ?? listened.reduce((sum, { track }) => sum + metricFor(track).skips, 0);
    const genres = new Map<string, number>();
    known.filter(({ track }) => track.genre !== 'Unknown').forEach(({ track }) => {
      const metric = metricFor(track);
      const weight = metric.listenTime || metric.plays * Math.max(track.duration, 60) || 1;
      genres.set(track.genre, (genres.get(track.genre) ?? 0) + weight);
    });
    const topGenre = Array.from(genres).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Still learning';
    const favorite = [...listened].sort((a, b) => metricFor(b.track).plays - metricFor(a.track).plays)[0]?.track;
    const familiarity = selected.tracks.length ? listened.length / selected.tracks.length * 100 : 0;
    const genreCoverage = selected.tracks.length
      ? known.filter(({ track }) => track.genreSource === 'musicbrainz' || track.genreSource === 'deezer').length / selected.tracks.length * 100
      : 0;
    const artistMap = new Map<string, { artist: string; tracks: number; plays: number; listenTime: number; score: number }>();
    selected.tracks.forEach((item) => {
      const track = state.tracks[item.id];
      const metrics = track ? metricFor(track) : { plays: 0, listenTime: 0, skips: 0 };
      const artist = track?.artist || item.artist || 'Unknown artist';
      const current = artistMap.get(artist) ?? { artist, tracks: 0, plays: 0, listenTime: 0, score: 0 };
      current.tracks += 1;
      current.plays += metrics.plays;
      current.listenTime += metrics.listenTime;
      current.score = current.listenTime + current.plays * 90 + current.tracks * 15;
      artistMap.set(artist, current);
    });
    const topArtists = Array.from(artistMap.values())
      .sort((a, b) => b.score - a.score || b.tracks - a.tracks)
      .slice(0, 8);
    const maxArtistScore = Math.max(1, ...topArtists.map((artist) => artist.score));

    return <div className="view-content playlist-detail">
      <button className="back-button" onClick={onBack}><ArrowLeft size={15} /> All playlists</button>
      <section className="detail-hero playlist-hero">
        <div className="playlist-art"><ListVideo size={34} /></div>
        <div><span className="eyebrow">Automatic playlist read</span><h1>{selected.title}</h1><p>{selected.trackCount || selected.tracks.length} tracks · Last scanned {formatDate(selected.lastSeenAt)}</p></div>
        <div className="insight-callout"><Sparkles size={16} /><span><strong>{Math.round(familiarity)}% familiar.</strong> {favorite ? <><button className="insight-track-link" onClick={() => onTrack({ id: favorite.id, title: favorite.title, artist: favorite.artist, duration: favorite.duration, artworkUrl: favorite.artworkUrl })}>{favorite.title}</button> is your most replayed track here.</> : 'Listen to this playlist to unlock a stronger read.'}</span></div>
      </section>
      <section className="kpi-grid playlist-kpis">
        <KpiCard label="Known tracks" value={`${listened.length}/${selected.tracks.length}`} subline="heard from this playlist" icon={Library} tone="lime" />
        <KpiCard label="Time together" value={formatHours(totalTime)} subline={`${plays} completed plays`} icon={Clock3} tone="blue" />
        <KpiCard label="Playlist skip rate" value={`${plays + skips ? (skips / (plays + skips) * 100).toFixed(1) : '0.0'}%`} subline={`${skips} skipped sessions`} icon={SkipForward} tone="coral" />
        <KpiCard label="Leading genre" value={topGenre} subline={`${Math.round(genreCoverage)}% API metadata coverage`} icon={Sparkles} tone="purple" />
      </section>
      <section className="panel playlist-artists-panel">
        <div className="panel-heading"><div><span className="eyebrow">Playlist signature</span><h2>Top artists</h2></div><small>BY PLAYS, TIME &amp; TRACK SHARE</small></div>
        {topArtists.length ? <div className="playlist-artists-list">{topArtists.map((artist, index) => (
          <div className="playlist-artist-row" key={artist.artist}>
            <span className="artist-rank">{String(index + 1).padStart(2, '0')}</span>
            <span className="artist-avatar">{artist.artist.slice(0, 1).toUpperCase()}</span>
            <span className="artist-copy"><strong>{artist.artist}</strong><small>{artist.tracks} track{artist.tracks === 1 ? '' : 's'} in playlist</small></span>
            <span className="artist-stat"><b>{artist.plays}</b><small>plays</small></span>
            <span className="artist-stat"><b>{formatHours(artist.listenTime)}</b><small>listened</small></span>
            <span className="artist-meter"><i style={{ width: `${Math.max(4, artist.score / maxArtistScore * 100)}%` }} /></span>
          </div>
        ))}</div> : <EmptyState icon={Headphones} title="No artists detected">Scroll through the playlist in YouTube Music to load its artist list.</EmptyState>}
      </section>
      <section className="panel playlist-track-panel">
        <div className="panel-heading"><div><span className="eyebrow">Playlist inventory</span><h2>Song-by-song read</h2></div><small>SELECT A TRACK FOR ITS OWN TAB</small></div>
        {selected.tracks.length ? <div className="playlist-track-list">{selected.tracks.map((item, index) => {
          const track = state.tracks[item.id];
          const playlistMetric = track ? metricFor(track) : { plays: 0, listenTime: 0, skips: 0 };
          const heardHere = Boolean(playlistMetric.plays || playlistMetric.listenTime || playlistMetric.skips);
          return <button key={`${item.id}-${index}`} onClick={() => onTrack(item)}><span className="playlist-index">{String(index + 1).padStart(2, '0')}</span><Artwork artworkUrl={item.artworkUrl || track?.artworkUrl} color={GENRE_COLORS[track?.genre ?? 'Unknown']} className="mini-art" iconSize={14} /><span className="playlist-track-copy"><strong>{item.title}</strong><small>{item.artist}</small></span>{track && heardHere ? <><span className="playlist-metric">{playlistMetric.plays}<small>playlist plays</small></span><span className="playlist-metric">{formatHours(playlistMetric.listenTime)}<small>in playlist</small></span><span className="heard-mark"><Check size={13} /> Heard</span></> : <span className="unheard-mark">Not heard here yet</span>}<ChevronRight size={15} /></button>;
        })}</div> : <EmptyState icon={ListVideo} title="Playlist detected, tracks still loading">Scroll through the opened playlist in YouTube Music; MusicViz will capture virtualized rows as they appear.</EmptyState>}
      </section>
    </div>;
  }

  return <div className="view-content">
    <section className="section-heading playlist-heading"><div><span className="eyebrow">Collection intelligence</span><h1>Playlist insights.</h1></div><p>Open a playlist on YouTube Music to analyze it automatically.</p></section>
    {playlists.length ? <section className="playlist-grid">{playlists.map((playlist) => {
      const matched = playlist.tracks.map((item) => state.tracks[item.id]).filter(Boolean);
      const listened = matched.filter((track) => track.plays || track.totalListenTime);
      const time = playlist.totalListenTime ?? listened.reduce((sum, track) => sum + track.totalListenTime, 0);
      const familiarity = playlist.tracks.length ? listened.length / playlist.tracks.length * 100 : 0;
      return <button className="playlist-card" key={playlist.id} onClick={() => onSelect(playlist)}>
        <div className="playlist-cover"><span /><ListVideo size={25} /></div>
        <div className="playlist-card-copy"><span className="eyebrow">AUTO-SCANNED</span><h2>{playlist.title}</h2><p>{playlist.trackCount || playlist.tracks.length} tracks · {formatHours(time)} listened</p><div className="familiarity"><span><i style={{ width: `${familiarity}%` }} /></span><b>{Math.round(familiarity)}% familiar</b></div></div>
        <ChevronRight size={18} />
      </button>;
    })}</section> : <section className="panel large-empty"><EmptyState icon={ListVideo} title="No playlists scanned yet">Open any playlist at music.youtube.com. MusicViz observes its loaded rows and adds an automatic insight card here—without uploading its contents.</EmptyState></section>}
    <aside className="how-it-works"><Info size={16} /><div><strong>How playlist scanning works</strong><p>YouTube Music virtualizes long lists. MusicViz updates a playlist snapshot as rows load, so scrolling through a long playlist improves coverage.</p></div></aside>
  </div>;
}

function TrackView({ track, state, onBack, backLabel, onRetryGenre, onOverrideMetadata, tooltipStyle }: {
  track: Track;
  state: MusicVizState;
  onBack: () => void;
  backLabel: string;
  onRetryGenre: () => void;
  onOverrideMetadata: (values: { title: string; artist: string; genre: string }) => Promise<void>;
  tooltipStyle: React.CSSProperties;
}) {
  const [editingMetadata, setEditingMetadata] = useState(false);
  const [overrideTitle, setOverrideTitle] = useState(track.title);
  const [overrideArtist, setOverrideArtist] = useState(track.artist);
  const [overrideGenre, setOverrideGenre] = useState(track.genre === 'Unknown' ? '' : track.genre);
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [overrideError, setOverrideError] = useState('');

  useEffect(() => {
    setOverrideTitle(track.title);
    setOverrideArtist(track.artist);
    setOverrideGenre(track.genre === 'Unknown' ? '' : track.genre);
  }, [track.artist, track.genre, track.title]);

  async function submitOverride(event: React.FormEvent) {
    event.preventDefault();
    setOverrideError('');
    setOverrideSaving(true);
    try {
      await onOverrideMetadata({ title: overrideTitle.trim(), artist: overrideArtist.trim(), genre: overrideGenre.trim() });
      setEditingMetadata(false);
    } catch (error) {
      setOverrideError(error instanceof Error ? error.message : 'Could not save metadata');
    } finally {
      setOverrideSaving(false);
    }
  }

  const daily = useMemo(() => dateRange(30).map((date) => {
    const metrics = state.daily[date]?.byTrack?.[track.id] ?? { plays: 0, listenTime: 0, skips: 0 };
    return { date, label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`)), ...metrics, minutes: Math.round(metrics.listenTime / 60) };
  }), [state.daily, track.id]);
  const sessions = track.sessionCount ?? track.plays + track.skips;
  const completion = completionFor(track, {
    plays: track.plays,
    skips: track.skips,
    listenTime: track.totalListenTime,
    sessions: track.sessionCount ?? track.plays + track.skips,
    completionTotal: track.totalCompletion,
  });
  const skipRate = sessions ? track.skips / sessions * 100 : 0;
  const average = sessions ? track.totalListenTime / sessions : 0;
  const color = GENRE_COLORS[track.genre] ?? GENRE_COLORS.Unknown;

  return <div className="view-content track-detail">
    <button className="back-button" onClick={onBack}><ArrowLeft size={15} /> {backLabel}</button>
    <section className="detail-hero track-hero">
      <Artwork artworkUrl={track.artworkUrl} color={color} className="large-album" iconSize={34} />
      <div className="track-title-block"><span className="eyebrow">Individual track intelligence</span><h1>{track.title}</h1><p>{track.artist} · {track.album}</p><span className="genre-pill" style={{ '--genre-color': color } as React.CSSProperties}>{track.genre}</span></div>
      {state.currentSession?.trackId === track.id && state.currentSession.active && <span className="now-playing"><i /> NOW PLAYING</span>}
    </section>
    <section className="kpi-grid track-kpis">
      <KpiCard label="Minutes listened" value={Math.round(track.totalListenTime / 60).toLocaleString()} subline={formatLongTime(track.totalListenTime)} icon={Headphones} tone="lime" />
      <KpiCard label="Completed plays" value={track.plays.toLocaleString()} subline={`${sessions} total sessions`} icon={Play} tone="blue" />
      <KpiCard label="Times skipped" value={track.skips.toLocaleString()} subline={`${skipRate.toFixed(1)}% session skip rate`} icon={SkipForward} tone="coral" />
      <KpiCard label="Avg. completion" value={`${Math.round(completion)}%`} subline={`${track.completedSessions ?? 0} sessions reached 90%`} icon={Activity} tone="purple" />
    </section>
    <section className="track-detail-grid">
      <article className="panel track-history-panel"><div className="panel-heading"><div><span className="eyebrow">Last 30 days</span><h2>Track activity</h2></div><div className="legend"><span className="lime-dot">Minutes</span><span className="purple-dot">Plays</span></div></div>
        <p className="sr-only">{track.title} has {track.plays} non-skipped plays, {track.skips} skips, and {Math.round(completion)} percent average completion.</p>
        {daily.some((item) => item.minutes || item.plays) ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={daily} accessibilityLayer aria-label={`Daily listening activity for ${track.title} over the last 30 days`} margin={{ top: 10, right: 8, left: -25, bottom: 0 }}><defs><linearGradient id="trackArea" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--lime)" stopOpacity={0.28}/><stop offset="95%" stopColor="var(--lime)" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5"/><XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={35} tick={{ fill: 'var(--muted-2)', fontSize: 10 }}/><YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-2)', fontSize: 10 }}/><Tooltip contentStyle={tooltipStyle}/><Area type="monotone" dataKey="minutes" stroke="var(--lime)" strokeWidth={2.5} fill="url(#trackArea)"/><Line type="monotone" dataKey="plays" stroke="var(--purple)" strokeWidth={2} dot={false}/></AreaChart></ResponsiveContainer></div> : <EmptyState icon={Activity} title="No recent activity">This playlist song has not been listened to yet. Its personal history will build here.</EmptyState>}
      </article>
      <aside className="panel track-facts"><div className="panel-heading"><div><span className="eyebrow">Track file</span><h2>Key signals</h2></div></div>
        <dl><div><dt><Clock3 size={15}/> Track length</dt><dd>{formatLongTime(track.duration)}</dd></div><div><dt><Play size={15}/> First played</dt><dd>{formatDate(track.firstPlayedAt)}</dd></div><div><dt><Activity size={15}/> Last played</dt><dd>{formatDate(track.lastPlayedAt)}</dd></div><div><dt><PauseCircle size={15}/> Avg. session</dt><dd>{Math.round(average)} seconds</dd></div><div><dt><Sparkles size={15}/> Genre source</dt><dd>{track.genreSource === 'musicbrainz' ? 'MusicBrainz API' : track.genreSource === 'deezer' ? 'Deezer API' : track.genreSource === 'manual' ? 'Manual override' : track.genreLookupStatus === 'pending' ? 'Looking up…' : 'Local estimate'}</dd></div></dl>
        {track.genreSource !== 'musicbrainz' && track.genreSource !== 'deezer' && track.genreSource !== 'manual' && state.settings.genreEnrichment && <button className="genre-retry-button" onClick={onRetryGenre} disabled={track.genreLookupStatus === 'pending'}><RefreshCw size={14} />{track.genreLookupStatus === 'pending' ? 'Looking up genre…' : 'Retry genre lookup'}</button>}
        {(track.genre === 'Unknown' || track.genreSource === 'heuristic' || track.genreSource === 'manual') && <button className="metadata-override-button" onClick={() => setEditingMetadata((current) => !current)}><SlidersHorizontal size={14} />{track.genreSource === 'manual' ? 'Edit metadata override' : 'Override missing metadata'}</button>}
        {editingMetadata && <form className="metadata-override-form" onSubmit={submitOverride}>
          <label><span>Track name</span><input required maxLength={240} value={overrideTitle} onChange={(event) => setOverrideTitle(event.target.value)} /></label>
          <label><span>Artist</span><input required maxLength={240} value={overrideArtist} onChange={(event) => setOverrideArtist(event.target.value)} /></label>
          <label><span>Genre</span><input required maxLength={80} list="musicviz-genre-suggestions" placeholder="e.g. House" value={overrideGenre} onChange={(event) => setOverrideGenre(event.target.value)} /><datalist id="musicviz-genre-suggestions">{Object.keys(GENRE_COLORS).filter((item) => item !== 'Unknown').map((item) => <option key={item} value={item} />)}</datalist></label>
          {overrideError && <p role="alert">{overrideError}</p>}
          <div><button type="button" className="settings-secondary-button" onClick={() => setEditingMetadata(false)}>Cancel</button><button type="submit" className="action-button" disabled={overrideSaving}>{overrideSaving ? 'Saving…' : 'Save override'}</button></div>
        </form>}
        <div className="track-read"><Sparkles size={16}/><p>{sessions === 0 ? 'This track is saved in a scanned playlist but has not entered your listening history yet.' : completion >= 80 ? 'Strong hold: you usually stay for most of this track.' : skipRate > 35 ? 'High-friction track: this song is skipped more often than it is completed.' : 'Mixed pattern: you return to this track, but listening depth varies.'}</p></div>
      </aside>
    </section>
  </div>;
}
