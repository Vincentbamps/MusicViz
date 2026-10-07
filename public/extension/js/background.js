/*
 * MusicViz background service worker
 * ----------------------------------
 * All analytics live under one chrome.storage.local key. No listening data is
 * transmitted off-device. Mutations are serialized because MV3 messages may
 * arrive while a previous storage read/write is still in flight.
 */

const STORAGE_KEY = 'musicviz_data';
const DAY_MS = 86_400_000;
const MAX_DAYS = 365;
const SESSION_ALARM = 'musicviz-session-tick';
const SESSION_ALARM_MINUTES = 0.5;
const MUSICBRAINZ_BASE = 'https://musicbrainz.org/ws/2';
const DEEZER_BASE = 'https://api.deezer.com';
const GENRE_LOOKUP_VERSION = 2;
const GENRE_ERROR_RETRY_MS = 10 * 60_000;
const GENRE_MISS_RETRY_MS = 30 * DAY_MS;
// chrome.storage.local is normally capped at 10 MiB. Keep headroom for the
// normalized write and browser bookkeeping instead of failing halfway through.
const MAX_IMPORT_BYTES = 9 * 1024 * 1024;
const DEFAULT_SETTINGS = Object.freeze({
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
});

function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  const oneOf = (candidate, values, fallback) => values.includes(candidate) ? candidate : fallback;
  return {
    trackingEnabled: source.trackingEnabled !== false,
    backgroundTracking: source.backgroundTracking !== false,
    playlistTracking: source.playlistTracking !== false,
    skipTracking: source.skipTracking !== false,
    earlySkipSeconds: oneOf(Number(source.earlySkipSeconds), [10, 20, 30, 45, 60], 30),
    positionJumpSeconds: oneOf(Number(source.positionJumpSeconds), [10, 15, 20, 30], 15),
    naturalEndGraceSeconds: oneOf(Number(source.naturalEndGraceSeconds), [3, 5, 8, 10], 5),
    heartbeatSeconds: oneOf(Number(source.heartbeatSeconds), [15, 30, 60], 30),
    genreEnrichment: source.genreEnrichment !== false,
    loadArtwork: source.loadArtwork !== false,
    retentionDays: oneOf(Number(source.retentionDays), [30, 90, 180, 365], 365),
    dashboardRefreshSeconds: oneOf(Number(source.dashboardRefreshSeconds), [10, 30, 60], 30),
    defaultRange: oneOf(Number(source.defaultRange), [7, 30, 90, 365], 30),
    theme: oneOf(source.theme, ['dark', 'light', 'system'], 'dark'),
    animations: source.animations !== false,
    compactRows: source.compactRows === true,
    showAlbumDetails: source.showAlbumDetails !== false,
  };
}

/** @returns {object} a fresh, migration-friendly state object. */
function createEmptyState() {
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

/** Local calendar day (not UTC), so late-night listening lands on the right day. */
function dayKey(timestamp = Date.now()) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Stable, compact FNV-1a-style hash; the unsigned result is stored in base36. */
function trackIdFor(title, artist) {
  const input = `${String(title).trim().toLowerCase()}|||${String(artist).trim().toLowerCase()}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Accept only remote HTTPS artwork URLs observed in YouTube Music's DOM. */
function sanitizeArtworkUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

/** Heuristic only: YouTube Music's DOM does not expose canonical genre data. */
function guessGenre(title, artist, album) {
  const text = `${title} ${artist} ${album}`.toLowerCase();
  const rules = [
    ['House', /\b(house|deep house|future house|progressive house)\b/i],
    ['Hip-Hop', /\b(hip[ -]?hop|rap|rapper|trap|drill|boom bap|grime)\b/i],
    ['Electronic', /\b(edm|electro|electronic|techno|trance|dubstep|drum and bass|dnb|synthwave)\b/i],
    ['R&B', /\b(r&b|rnb|rhythm and blues|neo soul)\b/i],
    ['Alternative', /\b(alternative|alt rock|post[- ]punk|shoegaze|new wave)\b/i],
    ['Indie', /\b(indie|bedroom pop|lo[- ]fi)\b/i],
    ['Latin', /\b(latin|reggaeton|bachata|salsa|cumbia|urbano|corridos)\b/i],
    ['Soul', /\b(soul|motown|gospel|funk)\b/i],
    ['Jazz', /\b(jazz|bebop|swing|big band)\b/i],
    ['Classical', /\b(classical|baroque|orchestra|symphony|opera)\b/i],
    ['Country', /\b(country|bluegrass|americana)\b/i],
    ['Reggae', /\b(reggae|dancehall|ska)\b/i],
    ['Ambient', /\b(ambient|downtempo|new age)\b/i],
    ['Rock', /\b(rock|metal|punk|grunge|hardcore|guitar)\b/i],
    ['Pop', /\b(pop|dance[ -]?pop|k-pop|j-pop|chart|hits)\b/i],
  ];
  return rules.find(([, pattern]) => pattern.test(text))?.[0] || 'Unknown';
}

/** Map MusicBrainz's community genres/tags into dashboard-friendly buckets. */
function canonicalGenreFromTags(tags) {
  const scores = {};
  for (const tag of tags || []) {
    const name = String(tag.name || '').toLowerCase();
    const weight = Math.max(1, Number(tag.count) || 1);
    const providerGenreMap = {
      dance: 'Electronic',
      electro: 'Electronic',
      'films/games': 'Unknown',
      kids: 'Unknown',
    };
    const genre = providerGenreMap[name] || guessGenre(name, '', '');
    if (genre !== 'Unknown') scores[genre] = (scores[genre] || 0) + weight;
  }
  return Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
}

/** Persist a preference profile weighted toward actual listening depth. */
function recomputePreferences(state) {
  const genreScores = {};
  let enriched = 0;
  const tracks = Object.values(state.tracks);
  for (const track of tracks) {
    if (track.genreSource === 'musicbrainz' || track.genreSource === 'deezer') enriched += 1;
    const genre = track.genre || 'Unknown';
    if (genre === 'Unknown') continue;
    const positive = (Number(track.totalListenTime) || 0) / 60 + (Number(track.plays) || 0) * 2;
    const penalty = (Number(track.skips) || 0) * 0.5;
    genreScores[genre] = (genreScores[genre] || 0) + Math.max(0.25, positive - penalty);
  }
  state.preferences = {
    genreScores,
    leadingGenre: Object.entries(genreScores).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown',
    apiCoverage: tracks.length ? enriched / tracks.length : 0,
    updatedAt: Date.now(),
  };
}

function ensureDaily(state, date = dayKey()) {
  if (!state.daily[date]) {
    state.daily[date] = {
      date,
      plays: 0,
      listenTime: 0,
      skips: 0,
      uniqueTracks: 0,
      // Per-track buckets make range + genre filtering and track detail charts exact.
      byTrack: {},
    };
  }
  const entry = state.daily[date];
  entry.byTrack ||= {};
  return entry;
}

function ensureDailyTrack(entry, trackId) {
  entry.byTrack[trackId] ||= {
    plays: 0,
    listenTime: 0,
    skips: 0,
    sessions: 0,
    completionTotal: 0,
  };
  const aggregate = entry.byTrack[trackId];
  if (!Number.isFinite(aggregate.sessions)) aggregate.sessions = (aggregate.plays || 0) + (aggregate.skips || 0);
  if (!Number.isFinite(aggregate.completionTotal)) aggregate.completionTotal = 0;
  entry.uniqueTracks = Object.keys(entry.byTrack).length;
  return aggregate;
}

function migrateAggregateCompletion(aggregate, track) {
  if (!aggregate || typeof aggregate !== 'object') return;
  const inferredSessions = (Number(aggregate.plays) || 0) + (Number(aggregate.skips) || 0);
  if (!Number.isFinite(aggregate.sessions)) aggregate.sessions = inferredSessions;
  if (!Number.isFinite(aggregate.completionTotal)) {
    const denominator = aggregate.sessions * (Number(track?.duration) || 0);
    const average = denominator > 0
      ? Math.max(0, Math.min(1, (Number(aggregate.listenTime) || 0) / denominator))
      : 0;
    aggregate.completionTotal = average * aggregate.sessions;
  }
}

/** Defensively migrate older state without deleting unknown future fields. */
function normalizeState(value) {
  const empty = createEmptyState();
  if (!value || typeof value !== 'object') return empty;
  const state = { ...empty, ...value };
  state.tracks = value.tracks && typeof value.tracks === 'object' ? value.tracks : {};
  state.daily = value.daily && typeof value.daily === 'object' ? value.daily : {};
  state.playlists = value.playlists && typeof value.playlists === 'object' ? value.playlists : {};
  state.preferences = value.preferences && typeof value.preferences === 'object'
    ? value.preferences
    : empty.preferences;
  state.settings = normalizeSettings(value.settings);
  state.totalPlays = Number(value.totalPlays) || 0;
  state.totalListenTime = Number(value.totalListenTime) || 0;
  state.totalSkips = Number(value.totalSkips) || 0;

  // v1.2 completion uses explicit session counters and accumulated ratios. This
  // migration estimates a baseline for records created by earlier versions.
  for (const track of Object.values(state.tracks)) {
    const inferredSessions = (Number(track.plays) || 0) + (Number(track.skips) || 0);
    if (!Number.isFinite(track.sessionCount)) track.sessionCount = inferredSessions;
    if (!Number.isFinite(track.totalCompletion)) {
      const denominator = track.sessionCount * (Number(track.duration) || 0);
      const average = denominator > 0
        ? Math.max(0, Math.min(1, (Number(track.totalListenTime) || 0) / denominator))
        : 0;
      track.totalCompletion = average * track.sessionCount;
    }
    if (!Number.isFinite(track.completedSessions)) track.completedSessions = Number(track.plays) || 0;
    if (!Number.isFinite(track.lastCompletion)) track.lastCompletion = 0;
  }
  for (const daily of Object.values(state.daily)) {
    for (const [trackId, aggregate] of Object.entries(daily.byTrack || {})) {
      migrateAggregateCompletion(aggregate, state.tracks[trackId]);
    }
  }
  for (const playlist of Object.values(state.playlists)) {
    playlist.byTrack ||= {};
    for (const [trackId, aggregate] of Object.entries(playlist.byTrack)) {
      migrateAggregateCompletion(aggregate, state.tracks[trackId]);
    }
  }
  return state;
}

async function readState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return normalizeState(stored[STORAGE_KEY]);
}

async function writeState(state) {
  recomputePreferences(state);
  state.lastUpdated = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

function pruneDaily(state) {
  const retentionDays = Number(state.settings?.retentionDays) || MAX_DAYS;
  const cutoff = dayKey(Date.now() - retentionDays * DAY_MS);
  for (const date of Object.keys(state.daily)) {
    if (date < cutoff) delete state.daily[date];
  }
}

function createTrack(payload, id, now) {
  const title = String(payload.title || 'Unknown title').trim();
  const artist = String(payload.artist || 'Unknown artist').trim();
  const album = String(payload.album || 'Unknown album').trim();
  return {
    id,
    title,
    artist,
    album,
    artworkUrl: sanitizeArtworkUrl(payload.artworkUrl),
    genre: guessGenre(title, artist, album),
    genres: [],
    genreSource: 'heuristic',
    genreLookupStatus: 'pending',
    genreLookupVersion: 0,
    genreFetchedAt: 0,
    playlistIds: payload.playlistId ? [String(payload.playlistId)] : [],
    duration: Math.max(0, Number(payload.duration) || 0),
    addedAt: now,
    plays: 0,
    totalListenTime: 0,
    skips: 0,
    sessionCount: 0,
    totalCompletion: 0,
    completedSessions: 0,
    lastCompletion: 0,
    lastPlayedAt: now,
    firstPlayedAt: now,
  };
}

function ensurePlaylistPlayback(state, playlistId, title = '', now = Date.now()) {
  if (!playlistId) return null;
  state.playlists[playlistId] ||= {
    id: playlistId,
    title: title || 'YouTube Music playlist',
    url: '',
    tracks: [],
    trackCount: 0,
    firstSeenAt: now,
    lastSeenAt: now,
    plays: 0,
    totalListenTime: 0,
    skips: 0,
    byTrack: {},
  };
  const playlist = state.playlists[playlistId];
  if (title) playlist.title = title;
  playlist.plays = Number(playlist.plays) || 0;
  playlist.totalListenTime = Number(playlist.totalListenTime) || 0;
  playlist.skips = Number(playlist.skips) || 0;
  playlist.byTrack ||= {};
  playlist.lastPlayedAt = now;
  return playlist;
}

function ensurePlaylistTrack(playlist, trackId) {
  if (!playlist) return null;
  playlist.byTrack[trackId] ||= {
    plays: 0,
    listenTime: 0,
    skips: 0,
    sessions: 0,
    completionTotal: 0,
  };
  const aggregate = playlist.byTrack[trackId];
  if (!Number.isFinite(aggregate.sessions)) aggregate.sessions = (aggregate.plays || 0) + (aggregate.skips || 0);
  if (!Number.isFinite(aggregate.completionTotal)) aggregate.completionTotal = 0;
  return aggregate;
}

function registerSession(state, session, now = Date.now()) {
  if (!session || session.sessionRegistered) return;
  const track = state.tracks[session.trackId];
  if (!track) return;
  track.sessionCount = (Number(track.sessionCount) || 0) + 1;
  const daily = ensureDaily(state, session.dailyDate || dayKey(now));
  ensureDailyTrack(daily, session.trackId).sessions += 1;
  session.sessionRegistered = true;
  session.completionCredited = 0;

  const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle, now);
  const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
  if (playlistTrack) {
    playlistTrack.sessions += 1;
    session.registeredPlaylistId = session.playlistId;
    session.playlistCompletionCredited = 0;
  }
}

function registerPlaylistSession(state, session, now = Date.now()) {
  if (!session?.playlistId || session.registeredPlaylistId === session.playlistId) return;
  const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle, now);
  const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
  if (!playlistTrack) return;
  playlistTrack.sessions += 1;
  session.registeredPlaylistId = session.playlistId;
  session.playlistCompletionCredited = 0;
}

/** Accumulate the live session ratio once, rather than deriving it from plays. */
function syncSessionCompletion(state, session, forcedRatio = null) {
  const track = state.tracks[session?.trackId];
  if (!track || !session?.sessionRegistered) return 0;
  const duration = Number(track.duration) || 0;
  const observedSeconds = Math.max(Number(session.listenTime) || 0, Number(session.maxPosition) || 0);
  const ratio = forcedRatio === null
    ? (duration > 0 ? Math.max(0, Math.min(1, observedSeconds / duration)) : 0)
    : Math.max(0, Math.min(1, Number(forcedRatio) || 0));
  const previous = Number(session.completionCredited) || 0;
  const delta = Math.max(0, ratio - previous);
  if (delta > 0) {
    track.totalCompletion = (Number(track.totalCompletion) || 0) + delta;
    const daily = ensureDaily(state, session.dailyDate || dayKey(session.startedAt));
    ensureDailyTrack(daily, session.trackId).completionTotal += delta;
    session.completionCredited = ratio;
  }

  registerPlaylistSession(state, session);
  if (session.registeredPlaylistId && session.registeredPlaylistId === session.playlistId) {
    const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle);
    const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
    const playlistPrevious = Number(session.playlistCompletionCredited) || 0;
    const playlistDelta = Math.max(0, ratio - playlistPrevious);
    if (playlistTrack && playlistDelta > 0) {
      playlistTrack.completionTotal += playlistDelta;
      session.playlistCompletionCredited = ratio;
    }
  }
  return ratio;
}

function finalizeSessionCompletion(state, session) {
  if (!session || session.completionFinalized) return;
  const ratio = syncSessionCompletion(state, session, session.endedNaturally ? 1 : null);
  const track = state.tracks[session.trackId];
  if (track) {
    track.lastCompletion = ratio;
    if (session.endedNaturally || ratio >= 0.9) {
      track.completedSessions = (Number(track.completedSessions) || 0) + 1;
    }
  }
  session.completionFinalized = true;
}

/** Credit listening time once to every aggregate that depends on it. */
function creditListenTime(state, session, seconds, timestamp = Date.now()) {
  const amount = Math.max(0, Math.min(90, Math.round(Number(seconds) || 0)));
  const track = state.tracks[session.trackId];
  if (!track || amount === 0) return;

  const date = dayKey(timestamp);
  const daily = ensureDaily(state, date);
  const dailyTrack = ensureDailyTrack(daily, session.trackId);
  session.listenTime = (Number(session.listenTime) || 0) + amount;
  track.totalListenTime = (Number(track.totalListenTime) || 0) + amount;
  track.lastPlayedAt = timestamp;
  daily.listenTime += amount;
  dailyTrack.listenTime += amount;
  state.totalListenTime += amount;
  syncSessionCompletion(state, session);

  const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle, timestamp);
  const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
  if (playlist && playlistTrack) {
    playlist.totalListenTime += amount;
    playlistTrack.listenTime += amount;
  }
}

/**
 * Capture the partial interval since the previous heartbeat. This avoids losing
 * the last few seconds when a listener pauses or changes tracks between ticks.
 */
function creditPendingInterval(state, session, now = Date.now(), maximum = 90) {
  if (!session?.active || !session.lastTickAt) return 0;
  const elapsed = Math.max(0, Math.floor((now - session.lastTickAt) / 1000));
  const credited = Math.min(elapsed, maximum);
  if (credited > 0) creditListenTime(state, session, credited, now);
  session.lastTickAt = now;
  return credited;
}

/** Finish a session. A skipped session is not also counted as a completed play. */
function commitSession(state, session, now = Date.now()) {
  if (!session) return;
  creditPendingInterval(state, session, now);
  finalizeSessionCompletion(state, session);
  const track = state.tracks[session.trackId];
  if (!track) return;

  const date = session.dailyDate || dayKey(session.startedAt || now);
  const daily = ensureDaily(state, date);
  const dailyTrack = ensureDailyTrack(daily, session.trackId);

  if (!session.skipped && !session.playCounted) {
    track.plays += 1;
    state.totalPlays += 1;
    daily.plays += 1;
    dailyTrack.plays += 1;
    const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle, now);
    const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
    if (playlist && playlistTrack) {
      playlist.plays += 1;
      playlistTrack.plays += 1;
    }
    session.playCounted = true;
  }
  track.lastPlayedAt = now;
}

function setBadge(active) {
  // Badge operations are best-effort; some Chromium forks can reject them while
  // shutting down a profile.
  try {
    chrome.action.setBadgeBackgroundColor({ color: active ? '#b9f24c' : '#454a47' });
    chrome.action.setBadgeText({ text: active ? '●' : '' });
    chrome.action.setBadgeTextColor?.({ color: active ? '#111411' : '#ffffff' });
  } catch {
    // The storage state remains authoritative even if the cosmetic badge fails.
  }
}

const genreRequests = new Map();
let genreApiQueue = Promise.resolve();
let lastMusicBrainzCallAt = 0;
let lastDeezerCallAt = 0;

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** MusicBrainz is rate-limited and can briefly return 503; retry with backoff. */
async function musicBrainzFetch(path) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const delay = Math.max(0, 1_250 - (Date.now() - lastMusicBrainzCallAt));
    if (delay) await wait(delay);
    lastMusicBrainzCallAt = Date.now();
    // Chromium silently discards a User-Agent supplied through fetch(). The
    // narrowly scoped Manifest V3 DNR rule in rules/musicbrainz-user-agent.json
    // identifies this request as MusicViz/1.8.3 with the public project URL.
    const response = await fetch(`${MUSICBRAINZ_BASE}${path}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return response.json();
    if ((response.status === 429 || response.status === 503) && attempt < 2) {
      await wait(1_500 * (attempt + 1));
      continue;
    }
    throw new Error(`MusicBrainz returned ${response.status}`);
  }
  throw new Error('MusicBrainz retry budget exhausted');
}

async function deezerFetch(path) {
  const delay = Math.max(0, 300 - (Date.now() - lastDeezerCallAt));
  if (delay) await wait(delay);
  lastDeezerCallAt = Date.now();
  const response = await fetch(`${DEEZER_BASE}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Deezer returned ${response.status}`);
  const data = await response.json();
  if (data?.error) throw new Error(`Deezer error ${data.error.code || 'unknown'}`);
  return data;
}

function uniqueGenreTags(values) {
  const byName = new Map();
  for (const value of values || []) {
    const name = String(value?.name || '').trim().toLowerCase();
    if (!name) continue;
    const current = byName.get(name);
    const count = Math.max(0, Number(value.count) || 0);
    if (!current || count > current.count) byName.set(name, { name, count });
  }
  return Array.from(byName.values()).sort((a, b) => b.count - a.count).slice(0, 12);
}

function cleanMetadataTitle(value) {
  return String(value || '')
    .replace(/(?:\[|\()(official\s*(music\s*)?video|official\s*audio|lyrics?|visuali[sz]er|clean( radio)? edit|audio)[^)\]]*(?:\]|\))/gi, ' ')
    .replace(/\((met|feat\.?|ft\.?|with)\s+[^)]*\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMetadataArtist(value) {
  return String(value || '')
    .replace(/\s+(feat\.?|ft\.?)\s+.*$/i, '')
    .replace(/\s+en\s+/gi, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** YouTube's localized "met/en" credits and uploader titles need search variants. */
function metadataSearchCandidates(rawTitle, rawArtist) {
  const title = cleanMetadataTitle(rawTitle);
  const artist = cleanMetadataArtist(rawArtist);
  const primaryArtist = artist.split(/\s*(?:,|&| x )\s*/i)[0].trim();
  const candidates = [
    { title, artist },
    { title, artist: primaryArtist },
    { title: String(rawTitle || '').trim(), artist },
  ];
  if (title.includes(' - ')) {
    const [left, ...rest] = title.split(' - ');
    const right = rest.join(' - ').trim();
    if (left && right) {
      candidates.push({ title: cleanMetadataTitle(right), artist: cleanMetadataArtist(left) });
      candidates.push({ title: cleanMetadataTitle(left), artist: cleanMetadataArtist(right) });
    }
  }
  return Array.from(new Map(candidates
    .filter((item) => item.title && item.artist)
    .map((item) => [`${item.title.toLowerCase()}|||${item.artist.toLowerCase()}`, item])).values()).slice(0, 5);
}

async function lookupMusicBrainzGenre(title, artist) {
  let recording = null;
  for (const candidate of metadataSearchCandidates(title, artist)) {
    const safeTitle = candidate.title.replace(/["\\]/g, ' ');
    const safeArtist = candidate.artist.replace(/["\\]/g, ' ');
    const query = encodeURIComponent(`recording:"${safeTitle}" AND artist:"${safeArtist}"`);
    const search = await musicBrainzFetch(`/recording/?query=${query}&fmt=json&limit=3`);
    recording = (search.recordings || []).find((item) => Number(item.score) >= 70) || null;
    if (recording) break;
  }
  const artistId = recording?.['artist-credit']?.[0]?.artist?.id;
  if (!recording?.id || !artistId) return null;

  const artistData = await musicBrainzFetch(`/artist/${encodeURIComponent(artistId)}?inc=genres+tags&fmt=json`);
  let tags = uniqueGenreTags([...(artistData.genres || []), ...(artistData.tags || [])]);
  if (canonicalGenreFromTags(tags) === 'Unknown') {
    const releaseGroupId = recording.releases?.find((release) => release?.['release-group']?.id)?.['release-group']?.id;
    if (releaseGroupId) {
      const releaseGroup = await musicBrainzFetch(`/release-group/${encodeURIComponent(releaseGroupId)}?inc=genres+tags&fmt=json`);
      tags = uniqueGenreTags([...tags, ...(releaseGroup.genres || []), ...(releaseGroup.tags || [])]);
    }
  }
  return {
    source: 'musicbrainz',
    canonicalGenre: canonicalGenreFromTags(tags),
    genres: tags.map((tag) => tag.name),
    recordingId: recording.id,
    artistId,
    confidence: Math.max(0, Math.min(1, Number(recording.score) / 100 || 0)),
  };
}

async function lookupDeezerGenre(title, artist) {
  for (const candidate of metadataSearchCandidates(title, artist)) {
    const query = encodeURIComponent(`track:"${candidate.title}" artist:"${candidate.artist}"`);
    const search = await deezerFetch(`/search?q=${query}&limit=3`);
    const match = search.data?.[0];
    const albumId = match?.album?.id;
    if (!match?.id || !albumId) continue;
    const album = await deezerFetch(`/album/${encodeURIComponent(albumId)}`);
    const tags = uniqueGenreTags((album.genres?.data || []).map((genre) => ({ name: genre.name, count: 1 })));
    const canonicalGenre = canonicalGenreFromTags(tags);
    if (canonicalGenre === 'Unknown') continue;
    return {
      source: 'deezer',
      canonicalGenre,
      genres: tags.map((tag) => tag.name),
      deezerTrackId: match.id,
      deezerAlbumId: albumId,
      confidence: 0.85,
    };
  }
  return null;
}

async function lookupGenreMetadata(title, artist) {
  let musicBrainzResult = null;
  let musicBrainzError = null;
  try {
    musicBrainzResult = await lookupMusicBrainzGenre(title, artist);
    if (musicBrainzResult && musicBrainzResult.canonicalGenre !== 'Unknown') return musicBrainzResult;
  } catch (error) {
    musicBrainzError = error;
  }
  try {
    const deezerResult = await lookupDeezerGenre(title, artist);
    if (deezerResult) return deezerResult;
  } catch (error) {
    if (musicBrainzError) throw new AggregateError([musicBrainzError, error], `${musicBrainzError.message}; ${error.message}`, { cause: error });
  }
  if (musicBrainzResult) return musicBrainzResult;
  if (musicBrainzError) throw musicBrainzError;
  return null;
}

function shouldEnrichGenre(track, now = Date.now()) {
  if (!track || track.genreSource === 'manual' || track.metadataOverridden) return false;
  if (track.genreLookupStatus === 'complete' &&
      (track.genreSource === 'musicbrainz' || track.genreSource === 'deezer')) return false;
  const lastAttempt = Number(track.genreLastAttemptAt) || 0;
  const version = Number(track.genreLookupVersion) || 0;
  if (version < GENRE_LOOKUP_VERSION) return true;
  if (!lastAttempt) return true;
  if (track.genreLookupStatus === 'error') return now - lastAttempt >= GENRE_ERROR_RETRY_MS;
  if (track.genreLookupStatus === 'not-found' || track.genreLookupStatus === 'no-match') {
    return now - lastAttempt >= GENRE_MISS_RETRY_MS;
  }
  return !track.genreFetchedAt;
}

/**
 * Enrich each track once. The network queue does not block playback messages;
 * its final storage write rejoins the serialized state-mutation queue.
 */
function queueGenreEnrichment(track) {
  if (!track?.id || genreRequests.has(track.id)) return;
  const request = genreApiQueue
    .catch(() => undefined)
    .then(() => lookupGenreMetadata(track.title, track.artist));
  genreApiQueue = request;
  genreRequests.set(track.id, request);

  request.then((metadata) => {
    mutationQueue = mutationQueue.catch(() => undefined).then(async () => {
      const state = await readState();
      const storedTrack = state.tracks[track.id];
      if (!storedTrack) return;
      storedTrack.genreLastAttemptAt = Date.now();
      storedTrack.genreFetchedAt = Date.now();
      storedTrack.genreLookupVersion = GENRE_LOOKUP_VERSION;
      if (metadata) {
        storedTrack.genres = metadata.genres;
        if (metadata.recordingId) storedTrack.musicbrainzRecordingId = metadata.recordingId;
        if (metadata.artistId) storedTrack.musicbrainzArtistId = metadata.artistId;
        if (metadata.deezerTrackId) storedTrack.deezerTrackId = metadata.deezerTrackId;
        if (metadata.deezerAlbumId) storedTrack.deezerAlbumId = metadata.deezerAlbumId;
        storedTrack.genreConfidence = metadata.confidence;
        storedTrack.genreLookupStatus = metadata.canonicalGenre === 'Unknown' ? 'no-match' : 'complete';
        if (metadata.canonicalGenre !== 'Unknown') {
          storedTrack.genre = metadata.canonicalGenre;
          storedTrack.genreSource = metadata.source;
        }
      } else {
        storedTrack.genreLookupStatus = 'not-found';
      }
      await writeState(state);
    });
  }).catch((error) => {
    console.warn('[MusicViz] genre lookup failed:', error);
    mutationQueue = mutationQueue.catch(() => undefined).then(async () => {
      const state = await readState();
      const storedTrack = state.tracks[track.id];
      if (!storedTrack) return;
      storedTrack.genreLookupStatus = 'error';
      storedTrack.genreLookupVersion = GENRE_LOOKUP_VERSION;
      storedTrack.genreLastAttemptAt = Date.now();
      await writeState(state);
    });
  }).finally(() => genreRequests.delete(track.id));
}

async function handleSongChanged(message) {
  const payload = message.payload || {};
  if (!payload.title || !payload.artist) return { ignored: true, reason: 'missing track identity' };

  const state = await readState();
  const now = Date.now();
  if (!state.settings.trackingEnabled) {
    if (state.currentSession) {
      commitSession(state, state.currentSession, now);
      state.currentSession = null;
      await writeState(state);
    }
    setBadge(false);
    return { ignored: true, reason: 'tracking disabled' };
  }
  const id = trackIdFor(payload.title, payload.artist);
  const previous = state.currentSession;
  const forceNewSession = Boolean(payload.forceNewSession);

  if (previous && (previous.trackId !== id || forceNewSession)) commitSession(state, previous, now);

  state.tracks[id] ||= createTrack(payload, id, now);
  const track = state.tracks[id];
  if (!track.metadataOverridden) {
    track.title = String(payload.title).trim() || track.title;
    track.artist = String(payload.artist).trim() || track.artist;
  }
  track.album = String(payload.album || '').trim() || track.album;
  track.artworkUrl = sanitizeArtworkUrl(payload.artworkUrl) || track.artworkUrl || '';
  track.duration = Math.max(track.duration || 0, Number(payload.duration) || 0);
  track.lastPlayedAt = now;
  if (!track.metadataOverridden && track.genre === 'Unknown') track.genre = guessGenre(track.title, track.artist, track.album);

  const rawPlaylistId = String(payload.playlistId || '').trim();
  const requestedPlaylistId = state.settings.playlistTracking && /^PL[\w-]+$/i.test(rawPlaylistId)
    ? rawPlaylistId
    : '';
  const playlistTitle = String(payload.playlistTitle || '').trim();
  const existingPlaylist = state.playlists[requestedPlaylistId];
  const knownPlaylistTrack = existingPlaylist?.tracks?.some((item) => item.id === id);
  const snapshotIsComplete = Boolean(existingPlaylist?.trackCount &&
    existingPlaylist.tracks.length >= existingPlaylist.trackCount);
  // When a complete playlist snapshot does not contain this track, YTM has
  // moved into autoplay recommendations while keeping the old `list` URL.
  // Keep tracking the song globally, but do not pollute playlist analytics.
  const playlistId = snapshotIsComplete && !knownPlaylistTrack ? '' : requestedPlaylistId;
  track.playlistIds = Array.isArray(track.playlistIds) ? track.playlistIds : [];
  if (playlistId && !track.playlistIds.includes(playlistId)) track.playlistIds.push(playlistId);
  ensurePlaylistPlayback(state, playlistId, playlistTitle, now);

  const daily = ensureDaily(state, dayKey(now));
  ensureDailyTrack(daily, id);

  if (!previous || previous.trackId !== id || forceNewSession) {
    state.currentSession = {
      trackId: id,
      startedAt: now,
      listenTime: 0,
      skipped: false,
      skipCounted: false,
      playCounted: false,
      active: Boolean(payload.isPlaying),
      lastTickAt: now,
      dailyDate: dayKey(now),
      playlistId,
      playlistTitle,
      maxPosition: 0,
      endedNaturally: false,
      completionFinalized: false,
    };
  } else {
    previous.active = Boolean(payload.isPlaying);
    previous.lastTickAt = now;
    previous.playlistId = playlistId;
    previous.playlistTitle = playlistId ? (playlistTitle || previous.playlistTitle || '') : '';
    state.currentSession = previous;
  }
  registerSession(state, state.currentSession, now);

  pruneDaily(state);
  await writeState(state);
  chrome.alarms.create(SESSION_ALARM, { periodInMinutes: SESSION_ALARM_MINUTES });
  setBadge(Boolean(payload.isPlaying));

  const shouldEnrich = state.settings.genreEnrichment && shouldEnrichGenre(track, now);
  if (shouldEnrich) queueGenreEnrichment({ id, title: track.title, artist: track.artist });
  return { trackId: id, genreLookupQueued: shouldEnrich };
}

async function handleHeartbeat(message) {
  const state = await readState();
  const session = state.currentSession;
  if (!state.settings.trackingEnabled || !session) return { ignored: true, reason: 'tracking disabled or no active session' };

  const now = Date.now();
  const rawHeartbeatPlaylistId = String(message.payload?.playlistId || '').trim();
  const heartbeatPlaylistId = state.settings.playlistTracking && /^PL[\w-]+$/i.test(rawHeartbeatPlaylistId)
    ? rawHeartbeatPlaylistId
    : '';
  session.maxPosition = Math.max(Number(session.maxPosition) || 0, Number(message.payload?.position) || 0);
  const heartbeatTrack = state.tracks[session.trackId];
  if (heartbeatTrack) {
    heartbeatTrack.duration = Math.max(heartbeatTrack.duration || 0, Number(message.payload?.duration) || 0);
  }
  if (heartbeatPlaylistId) {
    const playlist = state.playlists[heartbeatPlaylistId];
    const complete = Boolean(playlist?.trackCount && playlist.tracks.length >= playlist.trackCount);
    const included = playlist?.tracks?.some((item) => item.id === session.trackId);
    session.playlistId = complete && !included ? '' : heartbeatPlaylistId;
  } else {
    session.playlistId = '';
    session.playlistTitle = '';
  }
  session.active = true;
  const credited = creditPendingInterval(state, session, now, 90);
  syncSessionCompletion(state, session);
  await writeState(state);
  const track = state.tracks[session.trackId];
  if (state.settings.genreEnrichment && shouldEnrichGenre(track, now)) {
    queueGenreEnrichment({ id: track.id, title: track.title, artist: track.artist });
  }
  setBadge(true);
  return { credited };
}

async function handleSkip(message) {
  const state = await readState();
  const session = state.currentSession;
  if (!state.settings.trackingEnabled || !state.settings.skipTracking || !session || session.skipCounted) {
    return { ignored: true, reason: 'skip tracking disabled, already counted, or no session' };
  }

  const now = Date.now();
  session.maxPosition = Math.max(
    Number(session.maxPosition) || 0,
    Number(message?.payload?.maxPosition) || 0,
    Number(message?.payload?.position) || 0,
  );
  creditPendingInterval(state, session, now);
  syncSessionCompletion(state, session);
  const track = state.tracks[session.trackId];
  if (!track) return { ignored: true, reason: 'track missing' };

  const daily = ensureDaily(state, dayKey(now));
  const dailyTrack = ensureDailyTrack(daily, session.trackId);
  track.skips += 1;
  track.lastPlayedAt = now;
  daily.skips += 1;
  dailyTrack.skips += 1;
  state.totalSkips += 1;
  const playlist = ensurePlaylistPlayback(state, session.playlistId, session.playlistTitle, now);
  const playlistTrack = ensurePlaylistTrack(playlist, session.trackId);
  if (playlist && playlistTrack) {
    playlist.skips += 1;
    playlistTrack.skips += 1;
  }
  session.skipped = true;
  session.skipCounted = true;
  session.lastTickAt = now;
  await writeState(state);
  return { trackId: session.trackId };
}

async function handlePlaybackState(message) {
  const state = await readState();
  const session = state.currentSession;
  if (!session) return { ignored: true };

  const now = Date.now();
  const playing = Boolean(message.payload?.isPlaying);
  if (!playing && session.active) creditPendingInterval(state, session, now);
  session.active = playing;
  session.lastTickAt = now;
  await writeState(state);
  setBadge(playing);
  return { active: playing };
}

async function handleTrackEnded(message) {
  const state = await readState();
  const session = state.currentSession;
  if (!session) return { ignored: true };
  const now = Date.now();
  session.maxPosition = Math.max(
    Number(session.maxPosition) || 0,
    Number(message.payload?.position) || 0,
    Number(message.payload?.duration) || 0,
  );
  creditPendingInterval(state, session, now);
  session.endedNaturally = true;
  session.active = false;
  syncSessionCompletion(state, session, 1);
  commitSession(state, session, now);
  await writeState(state);
  setBadge(false);
  return { trackId: session.trackId, completion: 1 };
}

async function handleSessionEnded() {
  const state = await readState();
  if (state.currentSession) commitSession(state, state.currentSession, Date.now());
  state.currentSession = null;
  await writeState(state);
  setBadge(false);
  return { ended: true };
}

/** Store a snapshot whenever an opened playlist changes as tracks lazy-load. */
async function handlePlaylistOpened(message) {
  const payload = message.payload || {};
  const id = String(payload.id || '').trim();
  if (!/^PL[\w-]+$/i.test(id)) return { ignored: true, reason: 'not a real playlist id' };

  const state = await readState();
  if (!state.settings.playlistTracking) return { ignored: true, reason: 'playlist tracking disabled' };
  const now = Date.now();
  const previous = state.playlists[id];
  const declaredCount = Math.max(0, Number(payload.trackCount) || 0);
  const incoming = Array.isArray(payload.tracks)
    ? payload.tracks.slice(0, declaredCount || 1000).map((item) => ({
        id: trackIdFor(item.title || '', item.artist || ''),
        title: String(item.title || 'Unknown title').trim(),
        artist: String(item.artist || 'Unknown artist').trim(),
        duration: Math.max(0, Number(item.duration) || 0),
        artworkUrl: sanitizeArtworkUrl(item.artworkUrl),
      }))
    : [];

  // Long YTM playlists virtualize rows. Merge partial scans by stable track ID,
  // but never keep more items than the playlist header's declared song count.
  // That hard cap also removes recommendation rows saved by pre-1.0 builds.
  const mergedById = new Map();
  for (const item of previous?.tracks || []) mergedById.set(item.id, item);
  for (const item of incoming) mergedById.set(item.id, { ...mergedById.get(item.id), ...item });
  let tracks = Array.from(mergedById.values());
  if (declaredCount > 0) tracks = tracks.slice(0, declaredCount);
  else tracks = tracks.slice(0, 1000);

  // Reuse playlist thumbnails for known listening-history records so artwork is
  // available even before that song becomes the current player-bar item again.
  for (const item of incoming) {
    if (state.tracks[item.id] && item.artworkUrl) state.tracks[item.id].artworkUrl = item.artworkUrl;
  }

  state.playlists[id] = {
    id,
    title: String(payload.title || 'Untitled playlist').trim(),
    url: String(payload.url || ''),
    tracks,
    trackCount: declaredCount || tracks.length,
    firstSeenAt: previous?.firstSeenAt || now,
    lastSeenAt: now,
    lastPlayedAt: previous?.lastPlayedAt || 0,
    plays: Number(previous?.plays) || 0,
    totalListenTime: Number(previous?.totalListenTime) || 0,
    skips: Number(previous?.skips) || 0,
    byTrack: previous?.byTrack || {},
  };
  await writeState(state);
  return { playlistId: id, tracks: tracks.length };
}

async function handlePlayerCommand(message) {
  const command = String(message.payload?.command || '');
  if (!['PREVIOUS', 'PLAY_PAUSE', 'NEXT'].includes(command)) {
    return { delivered: false, error: 'Unknown playback command' };
  }
  try {
    const tabs = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
    const target = tabs.find((tab) => tab.audible)
      || tabs.find((tab) => tab.active)
      || [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (!target?.id) return { delivered: false, error: 'No YouTube Music tab found' };
    const response = await chrome.tabs.sendMessage(target.id, { type: 'PLAYER_COMMAND', command });
    return { delivered: Boolean(response?.ok), tabId: target.id, error: response?.error };
  } catch (error) {
    return { delivered: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function handleUpdateSettings(message) {
  const state = await readState();
  const previousTracking = state.settings.trackingEnabled;
  state.settings = normalizeSettings({ ...state.settings, ...(message.payload || {}) });
  if (previousTracking && !state.settings.trackingEnabled && state.currentSession) {
    commitSession(state, state.currentSession, Date.now());
    state.currentSession = null;
    setBadge(false);
  }
  pruneDaily(state);
  await writeState(state);
  return { settings: state.settings, state };
}

async function handleBulkRetryGenres() {
  const state = await readState();
  if (!state.settings.genreEnrichment) return { ignored: true, reason: 'genre enrichment disabled', count: 0 };
  const tracks = Object.values(state.tracks)
    .filter((track) => track.genreSource !== 'manual' && !track.metadataOverridden)
    .filter((track) => track.genreLookupStatus !== 'complete' ||
      (track.genreSource !== 'musicbrainz' && track.genreSource !== 'deezer'))
    .slice(0, 50);
  for (const track of tracks) {
    track.genreLookupStatus = 'pending';
    track.genreLookupVersion = 0;
    track.genreLastAttemptAt = 0;
  }
  await writeState(state);
  for (const track of tracks) queueGenreEnrichment({ id: track.id, title: track.title, artist: track.artist });
  return { state, count: tracks.length, queued: tracks.length > 0 };
}

async function handleOverrideMetadata(message) {
  const state = await readState();
  const trackId = String(message.payload?.trackId || '');
  const track = state.tracks[trackId];
  if (!track) return { saved: false, error: 'Track not found' };
  const title = String(message.payload?.title || '').trim().slice(0, 240);
  const artist = String(message.payload?.artist || '').trim().slice(0, 240);
  const genre = String(message.payload?.genre || '').trim().slice(0, 80);
  if (!title || !artist || !genre) return { saved: false, error: 'Title, artist and genre are required' };
  track.title = title;
  track.artist = artist;
  track.genre = genre;
  track.genres = [genre.toLowerCase()];
  track.genreSource = 'manual';
  track.genreLookupStatus = 'manual';
  track.genreLookupVersion = GENRE_LOOKUP_VERSION;
  track.genreFetchedAt = Date.now();
  track.genreLastAttemptAt = Date.now();
  track.genreConfidence = 1;
  track.metadataOverridden = true;
  await writeState(state);
  return { saved: true, track, state };
}

async function handleRetryGenre(message) {
  const state = await readState();
  const track = state.tracks[String(message.payload?.trackId || '')];
  if (!track) return { ignored: true, reason: 'track not found' };
  if (!state.settings.genreEnrichment) return { ignored: true, reason: 'genre enrichment disabled' };
  track.genreLookupStatus = 'pending';
  track.genreLookupVersion = 0;
  track.genreLastAttemptAt = 0;
  await writeState(state);
  queueGenreEnrichment({ id: track.id, title: track.title, artist: track.artist });
  return { state, trackId: track.id, queued: true };
}

async function handleImportData(message) {
  const payload = message.payload?.data;
  if (!payload || typeof payload !== 'object' || !payload.tracks || !payload.daily) {
    return { imported: false, error: 'Invalid MusicViz backup' };
  }
  let serializedBytes;
  try {
    serializedBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
  } catch {
    return { imported: false, error: 'Backup could not be serialized safely' };
  }
  if (serializedBytes > MAX_IMPORT_BYTES) {
    return { imported: false, error: 'Backup is too large for the local MusicViz storage budget' };
  }
  if (Object.keys(payload.tracks).length > 10_000 || Object.keys(payload.daily).length > 3_660 ||
      Object.keys(payload.playlists || {}).length > 1_000) {
    return { imported: false, error: 'Backup exceeds safe import limits' };
  }
  const state = normalizeState(structuredClone(payload));
  // A session from another browser moment must never restart as active.
  state.currentSession = null;
  pruneDaily(state);
  await writeState(state);
  setBadge(false);
  return { imported: true, state };
}

async function handleResetData() {
  const previous = await readState();
  const clean = createEmptyState();
  clean.settings = normalizeSettings(previous.settings);
  clean.lastUpdated = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEY]: clean });
  setBadge(false);
  return { state: clean };
}

async function handleSessionAlarm() {
  const state = await readState();
  const session = state.currentSession;
  if (!state.settings.trackingEnabled || !session?.active) return { credited: 0 };
  const now = Date.now();
  const silence = now - (Number(session.lastTickAt) || now);
  // Alarms survive service-worker suspension. A gap this large means the whole
  // browser likely slept/restarted; do not turn that offline time into listening.
  if (silence > 120_000) {
    session.active = false;
    session.lastTickAt = now;
    await writeState(state);
    setBadge(false);
    return { credited: 0, stale: true };
  }
  const credited = creditPendingInterval(state, session, now, 90);
  if (credited > 0) await writeState(state);
  return { credited };
}

async function handleMessage(message) {
  switch (message?.type) {
    case 'SONG_CHANGED': return handleSongChanged(message);
    case 'HEARTBEAT': return handleHeartbeat(message);
    case 'SKIP_DETECTED': return handleSkip(message);
    case 'PLAYBACK_STATE': return handlePlaybackState(message);
    case 'TRACK_ENDED': return handleTrackEnded(message);
    case 'SESSION_ENDED': return handleSessionEnded();
    case 'PLAYLIST_OPENED': return handlePlaylistOpened(message);
    case 'PLAYER_COMMAND': return handlePlayerCommand(message);
    case 'UPDATE_SETTINGS': return handleUpdateSettings(message);
    case 'OVERRIDE_METADATA': return handleOverrideMetadata(message);
    case 'RETRY_GENRE': return handleRetryGenre(message);
    case 'BULK_RETRY_GENRES': return handleBulkRetryGenres();
    case 'IMPORT_DATA': return handleImportData(message);
    case 'RESET_DATA': return handleResetData();
    case 'GET_SETTINGS': return { settings: (await readState()).settings };
    case 'GET_STATS': return { state: await readState() };
    default: return { ignored: true, reason: 'unknown message' };
  }
}

// Serialize all read-modify-write cycles. Without this queue, a heartbeat and a
// skip arriving together could both read the same old state and lose one update.
let mutationQueue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  mutationQueue = mutationQueue
    .catch(() => undefined)
    .then(() => handleMessage(message))
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => {
      console.error('[MusicViz] background message failed', error);
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    });
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SESSION_ALARM) return;
  mutationQueue = mutationQueue
    .catch(() => undefined)
    .then(() => handleSessionAlarm())
    .catch((error) => console.error('[MusicViz] session alarm failed', error));
});

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  if (!stored[STORAGE_KEY]) await chrome.storage.local.set({ [STORAGE_KEY]: createEmptyState() });
  chrome.alarms.create(SESSION_ALARM, { periodInMinutes: SESSION_ALARM_MINUTES });
  setBadge(false);
});

chrome.runtime.onStartup.addListener(async () => {
  chrome.alarms.create(SESSION_ALARM, { periodInMinutes: SESSION_ALARM_MINUTES });
  // A browser restart is not continuous listening. The restored YTM tab will
  // explicitly reactivate the session if media playback also resumes.
  const state = await readState();
  if (state.currentSession) {
    state.currentSession.active = false;
    state.currentSession.lastTickAt = Date.now();
    await writeState(state);
  }
  setBadge(false);
});
