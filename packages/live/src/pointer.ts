/**
 * Optional Pointer / Dexter-compatible gesture lane.
 * Translates high-level pointer intents (`point "Click the Apply button"`)
 * into grounded screen coordinates via UIA element table or an optional local
 * pointer model endpoint.
 */

import { ElementTable } from '@maaya/computer';

export interface PointerGesture {
  action: 'click' | 'move' | 'double' | 'right_click';
  x: number;
  y: number;
  confidence: number;
  source: 'uia' | 'pointer-model';
  label?: string;
}

export class PointerLane {
  private readonly endpoint?: string;

  constructor(endpoint?: string) {
    this.endpoint = endpoint;
  }

  async resolve(description: string, elements?: ElementTable): Promise<PointerGesture | null> {
    // 1. Prefer deterministic UIA grounding first
    if (elements) {
      const cleaned = description.replace(/^(?:click|press|tap|select|hover|move\s+to)\s+(?:the\s+)?/i, '').replace(/\s+(?:button|link|field|tab|icon)$/i, '').trim();
      const match = elements.findByText(cleaned);
      if (match?.bounds) {
        const cx = match.bounds[0] + Math.round(match.bounds[2] / 2);
        const cy = match.bounds[1] + Math.round(match.bounds[3] / 2);
        const action = /^double/i.test(description)
          ? 'double'
          : /^right/i.test(description)
            ? 'right_click'
            : /^(?:hover|move)/i.test(description)
              ? 'move'
              : 'click';
        return {
          action,
          x: cx,
          y: cy,
          confidence: 0.95,
          source: 'uia',
          label: match.title || match.label,
        };
      }
    }

    // 2. Optional external pointer model lane (e.g. local Dexter server on 127.0.0.1)
    if (this.endpoint) {
      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ instruction: description }),
        });
        if (res.ok) {
          const data: any = await res.json();
          if (typeof data.x === 'number' && typeof data.y === 'number') {
            return {
              action: data.action || 'click',
              x: Math.round(data.x),
              y: Math.round(data.y),
              confidence: Number(data.confidence ?? 0.8),
              source: 'pointer-model',
              label: description,
            };
          }
        }
      } catch {
        return null;
      }
    }

    return null;
  }
}
