import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./requirements.js', () => ({ buildTree: vi.fn() }));
vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));
vi.mock('./artifactIndex.js', () => ({ buildArtifactIndex: vi.fn() }));

import { buildTree } from './requirements.js';
import { resolveProjectById } from './projects.js';
import { buildArtifactIndex } from './artifactIndex.js';
import { evaluateAllConfidence, evaluateConfidence } from './confidence.js';

const TREE = [{
  id: 'BC-1',
  type: 'BC',
  title: 'A meaningful business case',
  status: 'draft',
  children: [],
}];

describe('confidence service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(buildTree).mockResolvedValue(TREE as any);
    vi.mocked(resolveProjectById).mockResolvedValue('/project');
    vi.mocked(buildArtifactIndex).mockResolvedValue(new Map([['BC-1', {
      body: '# Purpose\nA sufficiently detailed and specific business case body.\n## Outcome\nMeasurable value.',
      content: 'full content remains unchanged',
      filePath: '/project/requirements/business-case.md',
      frontmatter: { id: 'BC-1' },
    }]]));
  });

  it('evaluates a single artifact from the shared read-only index', async () => {
    const score = await evaluateConfidence('project', 'BC-1');

    expect(score.artifactId).toBe('BC-1');
    expect(score.overall).toBeGreaterThan(0);
    expect(buildArtifactIndex).toHaveBeenCalledOnce();
  });

  it('builds the tree and artifact index only once for all scores', async () => {
    const scores = await evaluateAllConfidence('project');

    expect(scores).toHaveLength(1);
    expect(buildTree).toHaveBeenCalledOnce();
    expect(buildArtifactIndex).toHaveBeenCalledOnce();
  });
});
