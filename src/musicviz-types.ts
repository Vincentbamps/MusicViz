export type RangeDays = 7 | 30 | 90 | 365;
export type ThemePreference = 'dark' | 'light' | 'system';

export interface MusicVizSettings {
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
