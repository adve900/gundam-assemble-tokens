export type TokenKind = 'timeline' | 'rws';

export type FactionTeam = 'blue' | 'red';

export type TriangleMode = 'auto' | 'right-solid' | 'left-solid' | 'all-hollow';

export type RwsNotchMode = 'auto' | 'top-left' | 'bottom-right';

export type BackdropStyle = 'team' | 'rws-gray' | 'dark';

export interface TokenItem {
  id: string;
  /** Token frame type: official Timeline avatar or official Remote Weapon System (Funnel) */
  tokenKind: TokenKind;
  /** Original filename or preset key */
  sourceName: string;
  /** Object URL or static URL for the original uploaded image */
  originalSrc: string;
  /** Loaded HTMLImageElement (kept in memory for fast re-rendering) */
  image: HTMLImageElement;
  /** Cached background-removed canvas when removeBg is active */
  processedCanvas: HTMLCanvasElement | null;
  processedTolerance: number;
  /** Unit display name (supports \n for 2 lines) */
  name: string;
  /** Show unit name label */
  showName: boolean;
  /** Relative font size multiplier (0.7 - 1.35) */
  fontScale: number;
  /** Faction team (Blue / Red) */
  team: FactionTeam;
  /** Timeline triangle solid indicator mode */
  triangleMode: TriangleMode;
  /** RWS inner chord tab placement (auto = Red top-left 210 deg, Blue bottom-right 30 deg) */
  rwsNotchMode: RwsNotchMode;
  /** Pan offset in normalized aperture radius units (-1 to +1) */
  offsetX: number;
  offsetY: number;
  /** Scale relative to aperture diameter (0.3 to 4.0) */
  scale: number;
  /** Horizontal mirror flip */
  flipX: boolean;
  /** Auto-remove solid border background (for Bandai white-bg renders) */
  removeBg: boolean;
  /** Color distance tolerance for edge flood-fill background removal (5 - 90) */
  bgTolerance: number;
  /** Detected whether image had uniform opaque border background */
  detectedSolidBg: boolean;
  /** Bottom vignette strength behind unit text (0 - 100) */
  vignette: number;
  /** Inner aperture backdrop preset */
  backdropStyle: BackdropStyle;
  /** Whether smart crop focused bust (for tall renders) or full subject */
  cropMode: 'bust' | 'fit';
}

export interface ExportSettings {
  size: 512 | 1024 | 2048;
  includeShadow: boolean;
  bothTeams: boolean;
}

export interface PrintSheetSettings {
  paper: 'a4' | 'letter';
  diameterMm: number;
  gapMm: number;
  copiesPerItem: number;
  /** Individual copy counts per token ID (0 skips item; falls back to copiesPerItem) */
  copiesById: Record<string, number>;
  includeCutMarks: boolean;
  bothTeams: boolean;
  bleedMm: number;
}
