import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MAX_READ_BYTES = 128 * 1024;

function resolvePath(target: string): string {
  const trimmed = target.trim();
  if (!trimmed || trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2));
  return path.resolve(trimmed);
}

export async function listDirectory(dirPath: string): Promise<Array<{ name: string; type: 'dir' | 'file'; size: number }>> {
  const resolved = resolvePath(dirPath);
  const entries = await fs.readdir(resolved, { withFileTypes: true });
  const results: Array<{ name: string; type: 'dir' | 'file'; size: number }> = [];
  for (const entry of entries.slice(0, 200)) {
    let size = 0;
    if (entry.isFile()) {
      try {
        const stat = await fs.stat(path.join(resolved, entry.name));
        size = stat.size;
      } catch {
        size = 0;
      }
    }
    results.push({
      name: entry.name,
      type: entry.isDirectory() ? 'dir' : 'file',
      size,
    });
  }
  return results;
}

export async function readTextFile(filePath: string): Promise<{ path: string; content: string; truncated: boolean }> {
  const resolved = resolvePath(filePath);
  const handle = await fs.open(resolved, 'r');
  try {
    const stat = await handle.stat();
    const readSize = Math.min(stat.size, MAX_READ_BYTES);
    const buffer = Buffer.alloc(readSize);
    await handle.read(buffer, 0, readSize, 0);
    return {
      path: resolved,
      content: buffer.toString('utf8'),
      truncated: stat.size > MAX_READ_BYTES,
    };
  } finally {
    await handle.close();
  }
}

export async function writeTextFile(filePath: string, content: string): Promise<{ path: string; bytesWritten: number }> {
  const resolved = resolvePath(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const buf = Buffer.from(content, 'utf8');
  await fs.writeFile(resolved, buf);
  return { path: resolved, bytesWritten: buf.byteLength };
}
