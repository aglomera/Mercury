import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { WindowInfo } from '../../shared/protocol';

const execFileAsync = promisify(execFile);

export class WindowController {
  async listWindows(): Promise<WindowInfo[]> {
    try {
      const { stdout } = await execFileAsync('wmctrl', ['-lpx'], { timeout: 5000 });
      return stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line): WindowInfo | null => {
          const match = line.match(/^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$/);
          if (!match) {
            return null;
          }
          const [, id, desktop, pidStr, wmClass, , title] = match;
          const pid = Number.parseInt(pidStr, 10);
          return {
            id,
            desktop,
            pid: Number.isNaN(pid) ? undefined : pid,
            wmClass,
            title: title.trim() || wmClass,
          };
        })
        .filter((item): item is WindowInfo => item !== null);
    } catch {
      return this.listWindowsWithXdotool();
    }
  }

  private async listWindowsWithXdotool(): Promise<WindowInfo[]> {
    try {
      const { stdout } = await execFileAsync('xdotool', ['search', '--onlyvisible', '--name', '.'], {
        timeout: 5000,
      });
      const ids = stdout.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 40);
      const result: WindowInfo[] = [];
      for (const id of ids) {
        try {
          const { stdout: title } = await execFileAsync('xdotool', ['getwindowname', id], { timeout: 2000 });
          if (title.trim()) {
            result.push({ id, title: title.trim(), desktop: '0' });
          }
        } catch {
          // Skip transient windows
        }
      }
      return result;
    } catch {
      return [];
    }
  }

  async focusWindow(id: string): Promise<void> {
    if (!id.trim()) throw new Error('ID da janela inválido.');
    try {
      await execFileAsync('wmctrl', ['-ia', id], { timeout: 5000 });
    } catch {
      await execFileAsync('xdotool', ['windowactivate', '--sync', id], { timeout: 5000 });
    }
  }

  async closeWindow(id: string): Promise<void> {
    if (!id.trim()) throw new Error('ID da janela inválido.');
    try {
      await execFileAsync('wmctrl', ['-ic', id], { timeout: 5000 });
    } catch {
      await execFileAsync('xdotool', ['windowclose', id], { timeout: 5000 });
    }
  }

  async launchApp(command: string, args: string[] = []): Promise<{ launched: string; pid?: number }> {
    const trimmed = command.trim();
    if (!trimmed) {
      throw new Error('Informe o nome ou comando do aplicativo.');
    }
    if (trimmed.includes('\n') || trimmed.includes('\0')) {
      throw new Error('Comando inválido.');
    }

    const child = spawn(trimmed, args, {
      detached: true,
      stdio: 'ignore',
      shell: false,
      env: process.env,
    });

    await new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', () => resolve());
    });

    child.unref();
    return { launched: [trimmed, ...args].join(' '), pid: child.pid };
  }
}
