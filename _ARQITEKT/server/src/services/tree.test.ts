import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('fs/promises', () => ({
  readFile: vi.fn(),
  readdir: vi.fn(),
}));
vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));

import { readFile, readdir } from 'fs/promises';
import { resolveProjectById } from './projects.js';
import { buildTree } from './tree.js';

const markdown = (type: string, id: string, parent?: string) => `---
type: ${type}
id: ${id}
title: ${id} title
status: draft
${parent ? `parent: ${parent}` : ''}
---
Body`;

describe('requirements tree hierarchy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveProjectById).mockResolvedValue('C:\\project');
    vi.mocked(readdir).mockImplementation(async (path) => {
      const normalized = String(path).replace(/\\/g, '/');
      if (normalized.endsWith('/solutions')) return ['SOL-1.md'] as any;
      if (normalized.endsWith('/user-stories')) return ['US-1.1.md'] as any;
      if (normalized.endsWith('/components')) return ['CMP-1.1.1.md'] as any;
      if (normalized.endsWith('/functions')) return ['FN-1.1.1.1.md'] as any;
      if (normalized.endsWith('/conversations')) return ['CONV-1.1.1.1.1.md'] as any;
      if (normalized.endsWith('/ui-specs')) return ['UI-1.1.1.md'] as any;
      return [] as any;
    });
    vi.mocked(readFile).mockImplementation(async (path) => {
      const normalized = String(path).replace(/\\/g, '/');
      if (normalized.endsWith('/00_BUSINESS_CASE.md')) return markdown('BusinessCase', 'BC-1') as any;
      if (normalized.endsWith('/SOL-1.md')) return markdown('Solution', 'SOL-1', 'BC-1') as any;
      if (normalized.endsWith('/US-1.1.md')) return markdown('UserStory', 'US-1.1', 'SOL-1') as any;
      if (normalized.endsWith('/CMP-1.1.1.md')) return markdown('Component', 'CMP-1.1.1', 'US-1.1') as any;
      if (normalized.endsWith('/FN-1.1.1.1.md')) return markdown('Function', 'FN-1.1.1.1', 'CMP-1.1.1') as any;
      if (normalized.endsWith('/CONV-1.1.1.1.1.md')) return markdown('ConversationFlow', 'CONV-1.1.1.1.1', 'FN-1.1.1.1') as any;
      if (normalized.endsWith('/UI-1.1.1.md')) return markdown('UISpec', 'UI-1.1.1', 'US-1.1') as any;
      throw Object.assign(new Error('Not found'), { code: 'ENOENT' });
    });
  });

  it('attaches UISpecs to stories and conversations to functions', async () => {
    const tree = await buildTree('project');
    const story = tree[0]?.children[0]?.children[0];
    const component = story?.children.find((node) => node.type === 'CMP');
    const uiSpec = story?.children.find((node) => node.type === 'UI');
    const fn = component?.children[0];

    expect(uiSpec?.parent).toBe('US-1.1');
    expect(fn?.children).toEqual([
      expect.objectContaining({ id: 'CONV-1.1.1.1.1', parent: 'FN-1.1.1.1' }),
    ]);
    expect(vi.mocked(readdir)).toHaveBeenCalledTimes(10);
  });
});
