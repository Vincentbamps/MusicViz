import { useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Database,
  Download,
  ExternalLink,
  ListVideo,
  Music2,
  Radio,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MusicVizSettings, RangeDays, ThemePreference } from '../musicviz-types';

const LOCAL_STORAGE_QUOTA_BYTES = 10 * 1024 * 1024;
const STORAGE_WARNING_RATIO = 0.75;
const PRIVACY_POLICY_URL = 'https://musicviz.vbweb.be/privacy';

interface SettingsTrack {
  genreSource?: 'musicbrainz' | 'deezer' | 'manual' | 'heuristic';
  genreLookupStatus?: string;
  metadataOverridden?: boolean;
}

interface SettingsState {
  tracks: Record<string, SettingsTrack>;
  daily: Record<string, unknown>;
  playlists: Record<string, { id: string }>;
  settings: MusicVizSettings;
}

function isRealPlaylistId(id: string): boolean {
  return /^PL[\w-]+$/i.test(id);
}

function formatBytes(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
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
  children: ReactNode;
  disabled?: boolean;
}) {
  return <div className={`setting-row ${disabled ? 'disabled' : ''}`}>
    <div><strong>{title}</strong><p>{description}</p></div>
    <div className="setting-control">{children}</div>
  </div>;
}

export default function SettingsView({ state, onChange, onReset, onRetryGenres, onExport, onImport, onOpenDashboard, notice }: {
  state: SettingsState;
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
  const storageRatio = Math.min(1, storageSize / LOCAL_STORAGE_QUOTA_BYTES);
  const storagePercent = Math.max(0, Math.round(storageRatio * 100));
  const storageTone = storageRatio >= 0.9 ? 'critical' : storageRatio >= STORAGE_WARNING_RATIO ? 'warning' : '';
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
        <SettingRow title="Privacy policy" description="Review exactly what stays local, what optional metadata is requested, and which permissions MusicViz uses."><a className="settings-policy-link" href={PRIVACY_POLICY_URL} target="_blank" rel="noreferrer">Read policy <ExternalLink size={14} /></a></SettingRow>
      </section>

      <section className="settings-section panel">
        <div className="settings-section-title"><SlidersHorizontal size={18} /><div><h2>Data &amp; dashboard</h2><p>Manage retention, defaults, refresh speed, and portable backups.</p></div></div>
        <SettingRow title="History retention" description="Automatically prune daily aggregates older than this period."><select aria-label="History retention" value={settings.retentionDays} onChange={(event) => void update({ retentionDays: Number(event.target.value) as 30 | 90 | 180 | 365 })}><option value={30}>30 days</option><option value={90}>90 days</option><option value={180}>180 days</option><option value={365}>365 days</option></select></SettingRow>
        <SettingRow title="Default dashboard range" description="Range selected when MusicViz opens a new dashboard session."><select aria-label="Default dashboard range" value={settings.defaultRange} onChange={(event) => void update({ defaultRange: Number(event.target.value) as RangeDays })}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option></select></SettingRow>
        <SettingRow title="Dashboard refresh" description="Fallback refresh interval; storage changes still appear immediately."><select aria-label="Dashboard refresh interval" value={settings.dashboardRefreshSeconds} onChange={(event) => void update({ dashboardRefreshSeconds: Number(event.target.value) as 10 | 30 | 60 })}><option value={10}>Every 10 seconds</option><option value={30}>Every 30 seconds</option><option value={60}>Every minute</option></select></SettingRow>
        <SettingRow title="Import or export MusicViz data" description="Move tracks, playlists, daily history, preferences, and settings between browsers."><div className="data-transfer-buttons"><button className="settings-secondary-button" onClick={() => importInputRef.current?.click()}><Upload size={15} /> Import JSON</button><button className="settings-secondary-button" onClick={onExport}><Download size={15} /> Export JSON</button><input ref={importInputRef} className="sr-only" type="file" accept="application/json,.json" aria-label="Import MusicViz JSON backup" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onImport(file).catch(() => undefined).finally(() => { event.target.value = ''; }); }} /></div></SettingRow>
        <div className={`storage-budget ${storageTone}`} role={storageRatio >= STORAGE_WARNING_RATIO ? 'alert' : 'status'}>
          <div className="storage-budget-copy"><Database size={16} /><span><strong>Local storage budget</strong><small>{formatBytes(storageSize)} of {formatBytes(LOCAL_STORAGE_QUOTA_BYTES)} used · {storagePercent}%</small></span></div>
          <div className="storage-budget-meter" aria-label={`${storagePercent}% of the local storage budget is used`}><i style={{ width: `${storagePercent}%` }} /></div>
          {storageRatio >= STORAGE_WARNING_RATIO && <p>Storage is filling up. Export a backup, then remove unneeded history before imports or future playlist scans run out of space.</p>}
        </div>
      </section>

      <section className="danger-zone" aria-labelledby="danger-title">
        <div className="danger-copy"><span><Trash2 size={19} /></span><div><h2 id="danger-title">Reset listening data</h2><p>Permanently delete tracks, sessions, playlists, daily aggregates, and preferences. Your settings will be kept.</p></div></div>
        {!confirmReset ? <button className="danger-button" onClick={() => setConfirmReset(true)}><Trash2 size={16} /> Reset data</button> : <div className="danger-confirm" role="alert"><p>This cannot be undone. Export a backup first if you may need this data later.</p><div><button className="settings-secondary-button" onClick={() => setConfirmReset(false)}>Cancel</button><button className="danger-button solid" disabled={resetting} onClick={() => void reset()}>{resetting ? 'Deleting…' : 'Delete everything'}</button></div></div>}
      </section>
    </div>
  </main>;
}

