export type ScreenCaptureMode = 'screen' | 'app';

export interface DisplayInfo {
  id: number;
  name: string;
  originX: number;
  originY: number;
  widthPx: number;
  heightPx: number;
  scale: number;
  isPrimary: boolean;
}

export interface ScreenFrame {
  seq: number;
  ts: number;
  width: number;
  height: number;
  jpegBytes: Buffer;
  hash: string;
  changed: boolean;
  diffScore: number;
  activeApp: string | null;
  displayId: number;
  masked?: boolean;
}

export interface CaptureConfig {
  maxEdge: number;
  jpegQuality: number;
  changeThreshold: number;
  heartbeatMs: number;
  intervalMs: number;
  mode: ScreenCaptureMode;
  targetApp?: string | null;
  excludedApps: string[];
  displayId?: number;
}

export const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  maxEdge: 1280,
  jpegQuality: 70,
  changeThreshold: 1.5,
  heartbeatMs: 2000,
  intervalMs: 250,
  mode: 'screen',
  targetApp: null,
  excludedApps: [],
};
