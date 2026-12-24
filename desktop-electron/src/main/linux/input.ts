import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ScreenController } from './screen';

const execFileAsync = promisify(execFile);

export type MouseButton = 'left' | 'right' | 'middle';

const BUTTON_CODE: Record<MouseButton, string> = {
  left: '1',
  middle: '2',
  right: '3',
};

const KEY_ALIAS_XDOTOOL: Record<string, string> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  shift: 'shift',
  super: 'super',
  meta: 'super',
  win: 'super',
  enter: 'Return',
  return: 'Return',
  esc: 'Escape',
  escape: 'Escape',
  tab: 'Tab',
  space: 'space',
  backspace: 'BackSpace',
  delete: 'Delete',
  del: 'Delete',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'Page_Up',
  pagedown: 'Page_Down',
};

function mapKeyForXdotool(key: string): string {
  const lower = key.trim().toLowerCase();
  return KEY_ALIAS_XDOTOOL[lower] ?? key.trim();
}

export class InputController {
  private readonly screen: ScreenController;

  constructor(screen: ScreenController) {
    this.screen = screen;
  }

  private resolveCoords(x: number, y: number, normalized = false): { x: number; y: number } {
    if (!normalized) {
      return { x: Math.round(x), y: Math.round(y) };
    }
    const dims = this.screen.getLastDimensions();
    const clampedX = Math.max(0, Math.min(1, x));
    const clampedY = Math.max(0, Math.min(1, y));
    return {
      x: Math.round(clampedX * Math.max(1, dims.width - 1)),
      y: Math.round(clampedY * Math.max(1, dims.height - 1)),
    };
  }

  async moveMouse(x: number, y: number, normalized = false): Promise<{ x: number; y: number }> {
    const pos = this.resolveCoords(x, y, normalized);
    await execFileAsync('xdotool', ['mousemove', '--sync', String(pos.x), String(pos.y)], { timeout: 5000 });
    return pos;
  }

  async clickMouse(options: {
    x?: number;
    y?: number;
    button?: MouseButton;
    clicks?: number;
    normalized?: boolean;
  }): Promise<{ x?: number; y?: number; button: MouseButton; clicks: number }> {
    const button = options.button ?? 'left';
    const clicks = Math.max(1, Math.min(3, options.clicks ?? 1));
    let pos: { x: number; y: number } | undefined;

    if (typeof options.x === 'number' && typeof options.y === 'number') {
      pos = await this.moveMouse(options.x, options.y, options.normalized);
    }

    await execFileAsync('xdotool', ['click', '--repeat', String(clicks), '--delay', '50', BUTTON_CODE[button]], {
      timeout: 5000,
    });
    return { ...pos, button, clicks };
  }

  async dragMouse(options: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    button?: MouseButton;
    normalized?: boolean;
  }): Promise<void> {
    const button = BUTTON_CODE[options.button ?? 'left'];
    const from = this.resolveCoords(options.fromX, options.fromY, options.normalized);
    const to = this.resolveCoords(options.toX, options.toY, options.normalized);
    await execFileAsync(
      'xdotool',
      [
        'mousemove',
        '--sync',
        String(from.x),
        String(from.y),
        'mousedown',
        button,
        'mousemove',
        '--sync',
        String(to.x),
        String(to.y),
        'mouseup',
        button,
      ],
      { timeout: 8000 },
    );
  }

  async scroll(deltaY: number, deltaX = 0): Promise<void> {
    const stepsY = Math.min(15, Math.max(1, Math.abs(Math.round(deltaY))));
    if (deltaY !== 0) {
      const btn = deltaY > 0 ? '5' : '4'; // 4 = up, 5 = down
      await execFileAsync('xdotool', ['click', '--repeat', String(stepsY), '--delay', '20', btn], {
        timeout: 5000,
      });
    }
    if (deltaX !== 0) {
      const stepsX = Math.min(15, Math.max(1, Math.abs(Math.round(deltaX))));
      const btn = deltaX > 0 ? '7' : '6'; // 6 = left, 7 = right
      await execFileAsync('xdotool', ['click', '--repeat', String(stepsX), '--delay', '20', btn], {
        timeout: 5000,
      });
    }
  }

  async typeText(text: string): Promise<void> {
    if (!text) return;
    await execFileAsync('xdotool', ['type', '--clearmodifiers', '--delay', '10', '--', text], {
      timeout: Math.max(5000, text.length * 40),
    });
  }

  async pressKeys(keys: string[]): Promise<void> {
    const cleaned = keys.map(mapKeyForXdotool).filter(Boolean);
    if (cleaned.length === 0) return;
    const combo = cleaned.join('+');
    await execFileAsync('xdotool', ['key', '--clearmodifiers', combo], { timeout: 5000 });
  }
}
