import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ScreenFrame } from '../../shared/protocol';

const execFileAsync = promisify(execFile);

export type ElectronCaptureFn = (options: { maxWidth: number; quality: number }) => Promise<ScreenFrame>;

export interface CaptureOptions {
  maxWidth?: number;
  quality?: number;
}

export class ScreenController {
  private electronCapture?: ElectronCaptureFn;
  private lastDimensions = { width: 1920, height: 1080 };

  setElectronCapture(fn: ElectronCaptureFn): void {
    this.electronCapture = fn;
  }

  getLastDimensions(): { width: number; height: number } {
    return { ...this.lastDimensions };
  }

  async capture(options: CaptureOptions = {}): Promise<ScreenFrame> {
    const maxWidth = Math.max(320, Math.min(2560, options.maxWidth ?? 1280));
    const quality = Math.max(30, Math.min(95, options.quality ?? 70));

    if (this.electronCapture) {
      try {
        const frame = await this.electronCapture({ maxWidth, quality });
        if (frame.width > 0 && frame.height > 0) {
          this.lastDimensions = { width: frame.width, height: frame.height };
        }
        return frame;
      } catch {
        // Fall through to CLI capture helpers on Linux
      }
    }

    const tmpFile = path.join(os.tmpdir(), `mercury-shot-${Date.now()}-${Math.random().toString(16).slice(2)}.jpg`);
    try {
      const isWayland = Boolean(process.env.WAYLAND_DISPLAY && !process.env.DISPLAY);
      if (isWayland) {
        await execFileAsync('grim', ['-t', 'jpeg', '-q', String(quality), tmpFile], { timeout: 10_000 });
      } else {
        try {
          await execFileAsync('scrot', ['-q', String(quality), '-o', tmpFile], { timeout: 10_000 });
        } catch {
          await execFileAsync('import', ['-window', 'root', '-quality', String(quality), tmpFile], { timeout: 10_000 });
        }
      }

      const buf = await fs.readFile(tmpFile);
      const dims = await this.probeResolution();
      this.lastDimensions = dims;

      return {
        mimeType: 'image/jpeg',
        width: dims.width,
        height: dims.height,
        base64: buf.toString('base64'),
        capturedAt: new Date().toISOString(),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Falha ao capturar tela. Verifique se há sessão gráfica ativa e scrot/grim/import instalado. Detalhe: ${msg}`,
      );
    } finally {
      await fs.rm(tmpFile, { force: true }).catch(() => {});
    }
  }

  private async probeResolution(): Promise<{ width: number; height: number }> {
    try {
      const { stdout } = await execFileAsync('xdotool', ['getdisplaygeometry'], { timeout: 3000 });
      const parts = stdout.trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
      if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
        return { width: parts[0], height: parts[1] };
      }
    } catch {
      // Keep last known dimensions
    }
    return this.lastDimensions;
  }
}
