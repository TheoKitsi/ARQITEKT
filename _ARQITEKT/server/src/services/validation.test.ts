import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./tree.js', () => ({ buildTree: vi.fn() }));
vi.mock('./confidence.js', () => ({ evaluateAllConfidence: vi.fn() }));
vi.mock('./pipeline.js', () => ({ loadGateDefinitions: vi.fn() }));
vi.mock('./projects.js', () => ({ resolveProjectById: vi.fn() }));
vi.mock('./artifactIndex.js', () => ({ buildArtifactIndex: vi.fn() }));
vi.mock('./semanticValidation.js', () => ({
  verifyParentChildCoherence: vi.fn(),
  verifySiblingFunctionConsistency: vi.fn(),
}));
vi.mock('./requirementHelpers.js', () => ({
  findArtifactFile: vi.fn(),
  STATUS_ORDER: ['idea', 'draft', 'review', 'approved', 'implemented'],
}));

import { buildTree } from './tree.js';
import { evaluateAllConfidence } from './confidence.js';
import { loadGateDefinitions } from './pipeline.js';
import { resolveProjectById } from './projects.js';
import { buildArtifactIndex } from './artifactIndex.js';
import { verifyParentChildCoherence, verifySiblingFunctionConsistency } from './semanticValidation.js';
import { validateProject } from './validation.js';

describe('validation confidence threshold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(buildTree).mockResolvedValue([]);
    vi.mocked(resolveProjectById).mockResolvedValue('/project');
    vi.mocked(buildArtifactIndex).mockResolvedValue(new Map());
    vi.mocked(verifyParentChildCoherence).mockResolvedValue([]);
    vi.mocked(verifySiblingFunctionConsistency).mockResolvedValue([]);
    vi.mocked(evaluateAllConfidence).mockResolvedValue([{
      artifactId: 'BC-1',
      overall: 80,
      structural: 80,
      semantic: 80,
      consistency: 80,
      boundary: 80,
      lastEvaluated: '2026-01-01T00:00:00.000Z',
    }]);
    vi.mocked(loadGateDefinitions).mockResolvedValue([{
      id: 'G0_IDEA_TO_BC',
      name: 'Idea to BC',
      from: 'IDEA',
      to: 'BC',
      mandatoryChecks: ['BC exists'],
      agents: ['socratic'],
      autoPassThreshold: 95,
      riskLevel: 'critical',
    }]);
  });

  it('maps artifact types to full configured gate IDs for V-017', async () => {
    const results = await validateProject('project');
    const confidenceResult = results.find((result) => result.ruleId === 'V-017');

    expect(confidenceResult).toEqual(expect.objectContaining({
      passed: false,
      affectedArtifacts: ['BC-1'],
    }));
    expect(confidenceResult?.details).toContain('G0_IDEA_TO_BC');
  });
});

describe('Metaketten v2 validation rules', () => {
  const tree = [{
    id: 'BC-1', type: 'BC', title: 'Business Case', status: 'approved', children: [{
      id: 'SOL-1', type: 'SOL', title: 'Solution', status: 'approved', parent: 'BC-1', children: [{
        id: 'US-1.1', type: 'US', title: 'Admin management screen', status: 'approved', parent: 'SOL-1', children: [{
          id: 'CMP-1.1.1', type: 'CMP', title: 'Management API', status: 'approved', parent: 'US-1.1', children: [{
            id: 'FN-1.1.1.1', type: 'FN', title: 'Create item', status: 'approved', parent: 'CMP-1.1.1', children: [],
          }],
        }, {
          id: 'UI-1.1.1', type: 'UI', title: 'Admin screen', status: 'approved', parent: 'US-1.1', children: [],
        }],
      }],
    }],
  }];

  const index = new Map<string, any>([
    ['BC-1', { body: 'WHO WHAT WHY FOR WHOM', content: '', filePath: '', frontmatter: { id: 'BC-1', estimated_effort: 'M', business_value: 5 } }],
    ['SOL-1', { body: 'ADR-1', content: '', filePath: '', frontmatter: { id: 'SOL-1' } }],
    ['US-1.1', {
      body: '## Acceptance Criteria\n- Given an authenticated user with role "admin"\n- When the user sends `POST /items` with 2 entries\n- Then HTTP status 201 is returned\n\nUI-1.1.1',
      content: 'acceptance criteria', filePath: '', frontmatter: { id: 'US-1.1', user_facing: true },
    }],
    ['CMP-1.1.1', { body: '', content: '', filePath: '', frontmatter: { id: 'CMP-1.1.1' } }],
    ['FN-1.1.1.1', {
      body: '## Preconditions\nThe admin is authenticated.\n---\n## Postconditions\nThe item ID is persisted.\n\nInput output error null empty timeout',
      content: '', filePath: '', frontmatter: { id: 'FN-1.1.1.1' },
    }],
    ['UI-1.1.1', { body: 'Screen specification', content: '', filePath: '', frontmatter: { id: 'UI-1.1.1', parent: 'US-1.1' } }],
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveProjectById).mockResolvedValue('/project');
    vi.mocked(loadGateDefinitions).mockResolvedValue([]);
    vi.mocked(verifyParentChildCoherence).mockResolvedValue([{
      subjectId: 'BC-1->SOL-1', passed: false, verified: false,
      reason: 'Semantic parent-child coherence has not been verified', cached: false,
    }]);
    vi.mocked(verifySiblingFunctionConsistency).mockResolvedValue([]);
  });

  it('evaluates deterministic V-021, V-022, V-024 and V-025 rules', async () => {
    const results = await validateProject('project', {
      tree: tree as any,
      confidenceScores: [],
      artifactIndex: index,
    });

    for (const ruleId of ['V-021', 'V-022', 'V-024', 'V-025']) {
      expect(results.filter((result) => result.ruleId === ruleId).every((result) => result.passed)).toBe(true);
    }
  });

  it('marks semantic cross-artifact checks as unresolved instead of passing them', async () => {
    const withSiblingFunction = structuredClone(tree) as any;
    withSiblingFunction[0].children[0].children[0].children[0].children.push({
      id: 'FN-1.1.1.2', type: 'FN', title: 'Delete item', status: 'approved', parent: 'CMP-1.1.1', children: [],
    });
    const extendedIndex = new Map(index);
    extendedIndex.set('FN-1.1.1.2', { body: '', content: '', filePath: '', frontmatter: { id: 'FN-1.1.1.2' } });
    vi.mocked(verifySiblingFunctionConsistency).mockResolvedValue([{
      subjectId: 'CMP-1.1.1', passed: false, verified: false,
      reason: 'Semantic sibling-function contradiction analysis has not been performed', cached: false,
    }]);

    const results = await validateProject('project', {
      tree: withSiblingFunction,
      confidenceScores: [],
      artifactIndex: extendedIndex,
    });

    expect(results.find((result) => result.ruleId === 'V-019')?.passed).toBe(false);
    expect(results.find((result) => result.ruleId === 'V-023')?.passed).toBe(false);
  });

  it('fails V-024 for a user-facing story without a UISpec', async () => {
    const withoutUi = new Map(index);
    withoutUi.delete('UI-1.1.1');
    withoutUi.set('US-1.1', {
      ...withoutUi.get('US-1.1'),
      body: 'A screen with a form and button but no UI artifact reference',
    });

    const results = await validateProject('project', {
      tree: tree as any,
      confidenceScores: [],
      artifactIndex: withoutUi,
    });

    expect(results.find((result) => result.ruleId === 'V-024')?.passed).toBe(false);
  });

  it('reports each direct V-016 status violation only once', async () => {
    const inconsistentTree = structuredClone(tree) as any;
    inconsistentTree[0].children[0].status = 'idea';
    inconsistentTree[0].children[0].children[0].status = 'idea';

    const results = await validateProject('project', {
      tree: inconsistentTree,
      confidenceScores: [],
      artifactIndex: index,
    });

    const componentFailures = results.filter(
      (result) => result.ruleId === 'V-016' && result.affectedArtifacts[0] === 'CMP-1.1.1',
    );
    expect(componentFailures).toHaveLength(1);
    expect(componentFailures[0]?.affectedArtifacts).toEqual(['CMP-1.1.1', 'US-1.1']);
  });
});
