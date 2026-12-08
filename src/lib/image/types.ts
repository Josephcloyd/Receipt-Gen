/** A raster image held in the browser as a data URL (never uploaded for guests). */
export interface ImageAsset {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}
