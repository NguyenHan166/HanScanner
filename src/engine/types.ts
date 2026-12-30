export interface Point {
  x: number;
  y: number;
}

/** Canonical corner order: [topLeft, topRight, bottomRight, bottomLeft] */
export type Quad = [Point, Point, Point, Point];

export type FilterType = 'original' | 'magic' | 'bw' | 'gray';

export type Rotation = 0 | 90 | 180 | 270;

export type DocumentMode = 'document' | 'id_card';

export interface PageAdjustments {
  /** Brightness offset: -50..+50 */
  brightness: number;
  /** Contrast offset: -50..+50 */
  contrast: number;
}

export const DEFAULT_ADJUSTMENTS: PageAdjustments = {
  brightness: 0,
  contrast: 0,
};

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  /** Opacity: 0.08..0.55 */
  opacity: number;
  fontSize: 'sm' | 'md' | 'lg';
  color: '#64748B' | '#DC2626' | '#1D4ED8';
  layout: 'tiled' | 'diagonal';
}

export interface SignatureAnnotation {
  id: string;
  type: 'signature';
  signatureId: string;
  dataUrl: string;
  /** Center X normalized 0..1 */
  x: number;
  /** Center Y normalized 0..1 */
  y: number;
  /** Width normalized 0..1 relative to page width */
  width: number;
  /** Aspect ratio (height / width) */
  aspectRatio: number;
}

export interface StrokeAnnotation {
  id: string;
  type: 'stroke';
  points: Point[];
  color: string;
  /** Width normalized relative to page width (e.g. 0.005) */
  width: number;
  opacity?: number;
}

export interface RedactAnnotation {
  id: string;
  type: 'redact';
  x: number;
  y: number;
  width: number;
  height: number;
  color: '#FFFFFF' | '#0A0E17';
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  text: string;
  /** Center X normalized 0..1 */
  x: number;
  /** Center Y normalized 0..1 */
  y: number;
  /** Font size normalized relative to page width (e.g. 0.04) */
  fontSize: number;
  color: string;
  bold?: boolean;
}

export type AnnotationItem =
  | SignatureAnnotation
  | StrokeAnnotation
  | RedactAnnotation
  | TextAnnotation;

export interface DetectionResult {
  quad: Quad;
  confidence: number;
}
