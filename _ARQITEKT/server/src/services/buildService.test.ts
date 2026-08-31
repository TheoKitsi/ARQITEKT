import { EventEmitter } from 'events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('child_process', () => ({ spawn: vi.fn() }));
vi.mock('fs/promises', () => ({ stat: vi.fn(), readFile: vi.fn() }));
vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));

import { spawn } from 'child_process';
import { readFile, stat } from 'fs/promises';
import { resolveProjectById } from './projects.js';
import { buildProject } from './buildService.js';

function successfulChild(output: string) {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  queueMicrotask(() => {
    child.stdout.emit('data', Buffer.from(output));
    child.emit('close', 0);
  });
  return child;
}

describe('buildProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveProjectById).mockResolvedValue('C:\\project');
    vi.mocked(readFile).mockResolvedValue(JSON.stringify({ scripts: { build: 'next build' } }));
    vi.mocked(stat).mockImplementation(async (path) => {
      const normalized = String(path).replace(/\\/g, '/');
      if (normalized.endsWith('/app') || normalized.endsWith('/package.json')) return {} as any;
      throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    });
  });

  it('installs missing dependencies before the first production build without a shell', async () => {
    vi.mocked(spawn)
      .mockImplementationOnce(() => successfulChild('installed') as any)
      .mockImplementationOnce(() => successfulChild('built') as any);

    const result = await buildProject('project');

    expect(result.success).toBe(true);
    expect(result.output).toContain('installed');
    expect(result.output).toContain('built');
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(vi.mocked(spawn).mock.calls[0]?.[1]).toEqual(['install', '--no-audit', '--no-fund']);
    expect(vi.mocked(spawn).mock.calls[0]?.[2]).not.toHaveProperty('shell');
    expect(vi.mocked(spawn).mock.calls[1]?.[1]).toEqual(['run', 'build']);
  });
});
