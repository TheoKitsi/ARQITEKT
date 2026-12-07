import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('fs/promises', () => ({
  mkdir: vi.fn(),
  readFile: vi.fn(),
  rename: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));
vi.mock('./llm.js', () => ({
  isLLMConfigured: vi.fn(),
  sendChatMessage: vi.fn(),
}));

import { readFile, writeFile } from 'fs/promises';
import { resolveProjectById } from './projects.js';
import { isLLMConfigured, sendChatMessage } from './llm.js';
import {
  clearSemanticValidationCacheForTests,
  verifyParentChildCoherence,
  verifySiblingFunctionConsistency,
} from './semanticValidation.js';

const tree = [{
  id: 'BC-1', type: 'BC', title: 'Business case', status: 'approved', children: [{
    id: 'SOL-1', type: 'SOL', title: 'Solution', status: 'approved', parent: 'BC-1', children: [{
      id: 'US-1.1', type: 'US', title: 'Story', status: 'approved', parent: 'SOL-1', children: [{
        id: 'CMP-1.1.1', type: 'CMP', title: 'Component', status: 'approved', parent: 'US-1.1', children: [{
          id: 'FN-1.1.1.1', type: 'FN', title: 'Create', status: 'approved', parent: 'CMP-1.1.1', children: [],
        }, {
          id: 'FN-1.1.1.2', type: 'FN', title: 'Delete', status: 'approved', parent: 'CMP-1.1.1', children: [],
        }],
      }],
    }],
  }],
}] as any;

function index(solutionBody = 'Solution stays within business scope') {
  return new Map<string, any>([
    ['BC-1', { body: 'Business scope', content: 'Business scope', filePath: '', frontmatter: {} }],
    ['SOL-1', { body: solutionBody, content: solutionBody, filePath: '', frontmatter: {} }],
    ['US-1.1', { body: 'User behavior', content: 'User behavior', filePath: '', frontmatter: {} }],
    ['CMP-1.1.1', { body: 'Technical component', content: 'Technical component', filePath: '', frontmatter: {} }],
    ['FN-1.1.1.1', { body: 'Pre create, post created', content: 'Pre create, post created', filePath: '', frontmatter: {} }],
    ['FN-1.1.1.2', { body: 'Pre existing, post deleted', content: 'Pre existing, post deleted', filePath: '', frontmatter: {} }],
  ]);
}

describe('semantic validation cache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSemanticValidationCacheForTests();
    vi.mocked(resolveProjectById).mockResolvedValue('C:\\project');
    vi.mocked(readFile).mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));
    vi.mocked(isLLMConfigured).mockResolvedValue(true);
  });

  it('reuses parent-child results while content hashes remain unchanged', async () => {
    vi.mocked(sendChatMessage).mockImplementation(async (messages) => {
      const payload = JSON.parse(messages[1]!.content);
      return {
        model: 'small-model',
        content: JSON.stringify({
          results: payload.pairs.map((pair: { id: string }) => ({
            id: pair.id,
            coherent: true,
            reason: 'Scope is consistent',
          })),
        }),
      };
    });

    const first = await verifyParentChildCoherence('project', tree, index());
    const second = await verifyParentChildCoherence('project', tree, index());

    expect(sendChatMessage).toHaveBeenCalledOnce();
    expect(first.every((result) => result.verified && !result.cached)).toBe(true);
    expect(second.every((result) => result.verified && result.cached)).toBe(true);
    const changed = await verifyParentChildCoherence('project', tree, index('New scope'), true);
    expect(changed.some((result) => !result.verified && !result.passed)).toBe(true);
    expect(changed.some((result) => result.cached && result.passed)).toBe(true);
    const siblings = await verifySiblingFunctionConsistency('project', tree, index(), true);
    expect(siblings.every((result) => !result.verified && !result.passed)).toBe(true);
    expect(sendChatMessage).toHaveBeenCalledOnce();
    expect(writeFile).toHaveBeenCalled();
    expect(vi.mocked(sendChatMessage).mock.calls[0]?.[2]).toEqual(expect.objectContaining({
      maxTokens: 1200,
      temperature: 0.1,
      projectId: 'project',
      task: 'V-019',
      jsonMode: true,
    }));
  });

  it('coalesces concurrent checks for the same semantic batch', async () => {
    let release: (() => void) | undefined;
    vi.mocked(sendChatMessage).mockImplementation(async (messages) => {
      await new Promise<void>((resolve) => { release = resolve; });
      const payload = JSON.parse(messages[1]!.content);
      return {
        model: 'small-model',
        content: JSON.stringify({
          results: payload.pairs.map((pair: { id: string }) => ({ id: pair.id, coherent: true, reason: 'OK' })),
        }),
      };
    });

    const first = verifyParentChildCoherence('project', tree, index());
    const second = verifyParentChildCoherence('project', tree, index());
    await vi.waitFor(() => expect(sendChatMessage).toHaveBeenCalledOnce());
    release?.();
    await Promise.all([first, second]);

    expect(sendChatMessage).toHaveBeenCalledOnce();
  });

  it('invalidates only changed semantic inputs', async () => {
    vi.mocked(sendChatMessage).mockImplementation(async (messages) => {
      const payload = JSON.parse(messages[1]!.content);
      return {
        model: 'small-model',
        content: JSON.stringify({
          results: payload.pairs.map((pair: { id: string }) => ({ id: pair.id, coherent: true, reason: 'OK' })),
        }),
      };
    });

    await verifyParentChildCoherence('project', tree, index());
    await verifyParentChildCoherence('project', tree, index('Changed solution scope'));

    expect(sendChatMessage).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(vi.mocked(sendChatMessage).mock.calls[1]![0][1]!.content);
    expect(secondPayload.pairs).toHaveLength(2);
    expect(secondPayload.pairs.map((pair: { id: string }) => pair.id)).toContain('BC-1->SOL-1');
  });

  it('hashes full content even when the prompt context is truncated', async () => {
    vi.mocked(sendChatMessage).mockImplementation(async (messages) => {
      const payload = JSON.parse(messages[1]!.content);
      return {
        model: 'small-model',
        content: JSON.stringify({
          results: payload.pairs.map((pair: { id: string }) => ({ id: pair.id, coherent: true, reason: 'OK' })),
        }),
      };
    });

    await verifyParentChildCoherence('project', tree, index(`${'x'.repeat(800)}A`));
    await verifyParentChildCoherence('project', tree, index(`${'x'.repeat(800)}B`));

    expect(sendChatMessage).toHaveBeenCalledTimes(2);
  });

  it('fails closed and does not cache malformed structured output', async () => {
    vi.mocked(sendChatMessage).mockResolvedValue({ content: 'not json', model: 'small-model' });

    const results = await verifyParentChildCoherence('project', tree, index());

    expect(results.every((result) => !result.verified && !result.passed)).toBe(true);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('does not make provider calls when no LLM is configured', async () => {
    vi.mocked(isLLMConfigured).mockResolvedValue(false);

    const results = await verifyParentChildCoherence('project', tree, index());

    expect(sendChatMessage).not.toHaveBeenCalled();
    expect(results.every((result) => !result.verified && !result.passed)).toBe(true);
  });

  it('validates sibling functions with one compact component call', async () => {
    vi.mocked(sendChatMessage).mockResolvedValue({
      model: 'small-model',
      content: JSON.stringify({
        results: [{ componentId: 'CMP-1.1.1', contradictionFree: true, reason: 'Contracts are compatible' }],
      }),
    });

    const results = await verifySiblingFunctionConsistency('project', tree, index());

    expect(results).toEqual([expect.objectContaining({
      subjectId: 'CMP-1.1.1',
      passed: true,
      verified: true,
    })]);
    expect(sendChatMessage).toHaveBeenCalledOnce();
  });
});
