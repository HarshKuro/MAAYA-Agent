/**
 * Accessibility UI element table and #N reference resolution.
 * Supports Windows UIA, macOS AX, and Linux AT-SPI element descriptors.
 */

export interface UIElement {
  id: number;
  role: string;
  title?: string;
  label?: string;
  placeholder?: string;
  help?: string;
  automationId?: string;
  ancestor?: string;
  dialog?: string;
  bounds?: [number, number, number, number]; // [x, y, width, height] in screenshot px
  enabled?: boolean;
  isPassword?: boolean;
  app?: string;
}

const NAME_KEYS: Array<keyof UIElement> = ['title', 'label', 'placeholder', 'help', 'automationId'];

export function quoteString(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

export function elementName(el: UIElement): string {
  for (const key of NAME_KEYS) {
    const val = el[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

export function elementRole(el: UIElement): string {
  const r = String(el.role || '');
  const stripped = r.startsWith('AX')
    ? r.slice(2)
    : r.startsWith('ControlType.')
      ? r.slice('ControlType.'.length)
      : r;
  return stripped.toLowerCase() || 'element';
}

export function elementDescribe(el: UIElement): string {
  const name = elementName(el);
  if (name) {
    return `${elementRole(el)} ${quoteString(name.slice(0, 80))}`;
  }
  if (el.ancestor && el.ancestor.trim()) {
    return `${elementRole(el)} in ${quoteString(el.ancestor.trim().slice(0, 80))}`;
  }
  return elementRole(el);
}

export function elementNames(el: UIElement): string[] {
  const out: string[] = [];
  for (const key of NAME_KEYS) {
    const val = el[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      out.push(val.trim());
    }
  }
  if (out.length === 0 && el.ancestor && el.ancestor.trim()) {
    out.push(el.ancestor.trim());
  }
  return out;
}

export function elementDialog(el: UIElement): string {
  return typeof el.dialog === 'string' ? el.dialog.trim() : '';
}

export class ElementTable {
  private readonly byId = new Map<number, UIElement>();

  constructor(elements: UIElement[] = []) {
    for (const el of elements) {
      this.byId.set(el.id, el);
    }
  }

  get(id: number): UIElement | undefined {
    return this.byId.get(id);
  }

  has(id: number): boolean {
    return this.byId.has(id);
  }

  all(): UIElement[] {
    return Array.from(this.byId.values());
  }

  size(): number {
    return this.byId.size;
  }

  findByText(query: string): UIElement | undefined {
    const q = query.trim().toLowerCase();
    if (!q) return undefined;
    for (const el of this.byId.values()) {
      for (const name of elementNames(el)) {
        if (name.toLowerCase().includes(q)) return el;
      }
    }
    return undefined;
  }

  formatForPrompt(maxItems = 60): string {
    const lines: string[] = [];
    let count = 0;
    for (const el of this.byId.values()) {
      if (count >= maxItems) break;
      const boundsStr = el.bounds ? ` [${el.bounds.join(',')}]` : '';
      const disabledStr = el.enabled === false ? ' (disabled)' : '';
      const pwdStr = el.isPassword ? ' (password-protected)' : '';
      lines.push(`#${el.id} ${elementDescribe(el)}${boundsStr}${disabledStr}${pwdStr}`);
      count++;
    }
    return lines.join('\n');
  }
}
