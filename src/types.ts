export type FactionTeam = 'blue' | 'red';

export type TriangleMode = 'auto' | 'right-solid' | 'left-solid' | 'all-hollow';

export interface TokenItem {
  id: string;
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
  /** Faction team (Blue = Federation / right solid triangle, Red = Zeon / left solid triangle) */
  team: FactionTeam;
  /** Triangle solid indicator mode */
  triangleMode: TriangleMode;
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
  /** Use authentic dark faction radial backdrop behind transparent images */
  useFactionBackdrop: boolean;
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
  includeCutMarks: boolean;
  bothTeams: boolean;
  bleedMm: number;
}
