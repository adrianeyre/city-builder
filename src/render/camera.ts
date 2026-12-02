/**
 * Camera maths (PRD §4.1): pan and zoom across three discrete zoom levels, with smooth animation
 * between them, always kept within the map bounds. Pure (no Pixi or DOM), so it is unit-tested.
 */
import type { ScreenPoint, ScreenRect } from './projection';

/** The three discrete zoom levels (world pixels to screen pixels). */
export const ZOOM_LEVELS = [0.25, 0.5, 1] as const;
export const DEFAULT_ZOOM_INDEX = 1;
/** Time constant of the smooth zoom (ms); about 95% of the way after three of these. */
const ZOOM_TIME_CONSTANT_MS = 60;
/** How much of the viewport may show beyond the map edge, so edge tiles can be centred. */
const BOUNDS_MARGIN = 0.5;

export class Camera {
  /** World-screen point at the centre of the viewport. */
  x = 0;
  y = 0;
  zoom: number = ZOOM_LEVELS[DEFAULT_ZOOM_INDEX];
  private zoomIndex = DEFAULT_ZOOM_INDEX;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private bounds: ScreenRect = { x: 0, y: 0, width: 0, height: 0 };
  /** World point kept under `anchorScreen` while a zoom animates. */
  private anchorWorld: ScreenPoint | null = null;
  private anchorScreen: ScreenPoint | null = null;

  get levelIndex(): number {
    return this.zoomIndex;
  }

  get targetZoom(): number {
    return ZOOM_LEVELS[this.zoomIndex]!;
  }

  get animating(): boolean {
    return this.zoom !== this.targetZoom;
  }

  get viewport(): { width: number; height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.clamp();
  }

  /** The world-screen rectangle the camera may show (normally the projected map). */
  setBounds(bounds: ScreenRect): void {
    this.bounds = bounds;
    this.clamp();
  }

  centerOn(point: ScreenPoint): void {
    this.x = point.sx;
    this.y = point.sy;
    this.clamp();
  }

  /** Viewport pixel to world-screen point. */
  screenToWorld(px: number, py: number): ScreenPoint {
    return {
      sx: this.x + (px - this.viewportWidth / 2) / this.zoom,
      sy: this.y + (py - this.viewportHeight / 2) / this.zoom,
    };
  }

  /** World-screen point to viewport pixel. */
  worldToScreen(point: ScreenPoint): { px: number; py: number } {
    return {
      px: (point.sx - this.x) * this.zoom + this.viewportWidth / 2,
      py: (point.sy - this.y) * this.zoom + this.viewportHeight / 2,
    };
  }

  /** The world-screen rectangle currently visible. */
  visibleRect(): ScreenRect {
    const width = this.viewportWidth / this.zoom;
    const height = this.viewportHeight / this.zoom;
    return { x: this.x - width / 2, y: this.y - height / 2, width, height };
  }

  /** Pans by a distance in viewport pixels (positive moves the view right/down). */
  panBy(dxPixels: number, dyPixels: number): void {
    this.x += dxPixels / this.zoom;
    this.y += dyPixels / this.zoom;
    this.clamp();
  }

  /** Starts a smooth zoom to a discrete level, keeping the world point under `anchor` still. */
  zoomToLevel(index: number, anchor?: { px: number; py: number }): void {
    const clamped = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index));
    if (clamped === this.zoomIndex && !this.animating) return;
    this.zoomIndex = clamped;
    const px = anchor?.px ?? this.viewportWidth / 2;
    const py = anchor?.py ?? this.viewportHeight / 2;
    this.anchorScreen = { sx: px, sy: py };
    this.anchorWorld = this.screenToWorld(px, py);
  }

  zoomIn(anchor?: { px: number; py: number }): void {
    this.zoomToLevel(this.zoomIndex + 1, anchor);
  }

  zoomOut(anchor?: { px: number; py: number }): void {
    this.zoomToLevel(this.zoomIndex - 1, anchor);
  }

  /** Advances the smooth zoom animation. Returns true if anything moved. */
  update(dtMs: number): boolean {
    if (!this.animating) return false;
    const target = this.targetZoom;
    const t = 1 - Math.exp(-Math.max(0, dtMs) / ZOOM_TIME_CONSTANT_MS);
    // Interpolate in log space so zooming in and out feel equally fast.
    const next = Math.exp(Math.log(this.zoom) + (Math.log(target) - Math.log(this.zoom)) * t);
    this.zoom = Math.abs(next - target) / target < 0.002 ? target : next;
    if (this.anchorWorld && this.anchorScreen) {
      this.x = this.anchorWorld.sx - (this.anchorScreen.sx - this.viewportWidth / 2) / this.zoom;
      this.y = this.anchorWorld.sy - (this.anchorScreen.sy - this.viewportHeight / 2) / this.zoom;
    }
    if (!this.animating) {
      this.anchorWorld = null;
      this.anchorScreen = null;
    }
    this.clamp();
    return true;
  }

  /** Keeps the view within the map: the centre may not leave the bounds plus a small margin. */
  clamp(): void {
    const halfW = this.viewportWidth / this.zoom / 2;
    const halfH = this.viewportHeight / this.zoom / 2;
    const marginX = halfW * BOUNDS_MARGIN;
    const marginY = halfH * BOUNDS_MARGIN;
    const b = this.bounds;
    this.x = clampAxis(this.x, b.x + halfW - marginX, b.x + b.width - halfW + marginX);
    this.y = clampAxis(this.y, b.y + halfH - marginY, b.y + b.height - halfH + marginY);
  }
}

/** Clamps to [min, max], or centres when the range is inverted (the view is larger than the map). */
function clampAxis(value: number, min: number, max: number): number {
  if (min > max) return (min + max) / 2;
  return Math.max(min, Math.min(max, value));
}
