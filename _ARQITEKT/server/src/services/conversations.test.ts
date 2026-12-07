import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import { listConversations, readConversation, saveConversation } from './conversations.js';
import { resolveProjectById } from './projects.js';

vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));

it('round-trips headings inside messages and assigns distinct IDs to simultaneous saves', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'arqitekt-chat-'));
  vi.mocked(resolveProjectById).mockResolvedValue(dir);
  const chat = {
    title: 'Review "A" & B',
    messages: [{ role: 'assistant' as const, content: '## Decision\nKeep it.\n\n## User\nA quoted example.' }],
  };
  try {
    const [first, second] = await Promise.all([saveConversation('p', chat), saveConversation('p', chat)]);
    expect(first.id).not.toBe(second.id);
    expect(await readConversation('p', first.id)).toEqual(first);
    expect(await listConversations('p')).toHaveLength(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
