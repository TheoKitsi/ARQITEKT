import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies
vi.mock('./requirements.js', () => ({
  buildTree: vi.fn(),
  validateProject: vi.fn(),
  getStats: vi.fn(),
}));
vi.mock('./confidence.js', () => ({
  evaluateAllConfidence: vi.fn(),
  averageConfidence: vi.fn(),
}));
vi.mock('./baseline.js', () => ({
  getBaseline: vi.fn(),
  checkDrift: vi.fn(),
}));
vi.mock('./traceability.js', () => ({
  findOrphans: vi.fn(),
}));
vi.mock('../config.js', () => ({
  config: { workspaceRoot: '/mock/workspace', hubRoot: '/mock/hub' },
}));
vi.mock('fs/promises', () => ({
  readFile: vi.fn(),
}));
vi.mock('./yaml.js', () => ({
  parseYaml: vi.fn(),
}));

import { readFile } from 'fs/promises';
import { parseYaml } from './yaml.js';
import { buildTree, validateProject, getStats } from './requirements.js';
import { evaluateAllConfidence, averageConfidence } from './confidence.js';
import { checkDrift, getBaseline } from './baseline.js';
import { findOrphans } from './traceability.js';
import { evaluateGate, getProjectPipeline, invalidateGateCache, loadGateDefinitions } from './pipeline.js';

const mockReadFile = vi.mocked(readFile);
const mockParseYaml = vi.mocked(parseYaml);
const mockBuildTree = vi.mocked(buildTree);
const mockValidate = vi.mocked(validateProject);
const mockGetStats = vi.mocked(getStats);
const mockEvalAll = vi.mocked(evaluateAllConfidence);
const mockAvgConf = vi.mocked(averageConfidence);
const mockGetBaseline = vi.mocked(getBaseline);
const mockCheckDrift = vi.mocked(checkDrift);
const mockFindOrphans = vi.mocked(findOrphans);

const GATE_DEFS = [
  { id: 'G0_IDEA_TO_BC', name: 'Idea -> BC', from: 'IDEA', to: 'BC', mandatoryChecks: ['bc_exists', 'bc_has_who', 'bc_has_what', 'bc_has_why'], agents: ['socratic'], autoPassThreshold: 90, riskLevel: 'medium' },
  { id: 'G1_BC_TO_SOL', name: 'BC -> SOL', from: 'BC', to: 'SOL', mandatoryChecks: ['sol_exists', 'sol_linked_to_bc'], agents: ['devils_advocate'], autoPassThreshold: 85, riskLevel: 'medium' },
  { id: 'G2_SOL_TO_US', name: 'SOL -> US', from: 'SOL', to: 'US', mandatoryChecks: ['us_exists', 'us_has_actor'], agents: ['constraint'], autoPassThreshold: 85, riskLevel: 'medium' },
  { id: 'G3_US_TO_CMP', name: 'US -> CMP', from: 'US', to: 'CMP', mandatoryChecks: ['cmp_exists'], agents: ['example'], autoPassThreshold: 80, riskLevel: 'high' },
  { id: 'G4_CMP_TO_FN', name: 'CMP -> FN', from: 'CMP', to: 'FN', mandatoryChecks: ['fn_exists'], agents: ['boundary'], autoPassThreshold: 80, riskLevel: 'high' },
  { id: 'G5_FN_TO_CODE', name: 'FN -> CODE', from: 'FN', to: 'CODE', mandatoryChecks: ['fn_approved'], agents: ['socratic', 'boundary'], autoPassThreshold: 95, riskLevel: 'critical' },
  { id: 'G6_CODE_TO_DEPLOY', name: 'CODE -> DEPLOY', from: 'CODE', to: 'DEPLOY', mandatoryChecks: ['release_evidence'], agents: ['constraint'], autoPassThreshold: 95, riskLevel: 'critical' },
];

const TREE_WITH_BC_AND_SOL = [
  {
    id: 'BC-1',
    type: 'BC',
    title: 'Test BC with WHO WHAT WHY FOR WHOM sections',
    status: 'draft',
    children: [
      {
        id: 'SOL-1',
        type: 'SOL',
        title: 'Solution',
        status: 'draft',
        children: [
          {
            id: 'US-1.1',
            type: 'US',
            title: 'As a user I want to do X',
            status: 'idea',
            children: [],
          },
        ],
      },
    ],
  },
];

describe('pipeline service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateGateCache();
    mockReadFile.mockResolvedValue('mock yaml' as any);
    mockParseYaml.mockReturnValue({ gates: GATE_DEFS });
    mockBuildTree.mockResolvedValue(TREE_WITH_BC_AND_SOL as any);
    mockValidate.mockResolvedValue([]);
    mockGetStats.mockResolvedValue({
      bc: 1, sol: 1, us: 1, cmp: 0, fn: 0,
      inf: 0, adr: 0, ntf: 0, conv: 0, fbk: 0,
    } as any);
    mockEvalAll.mockResolvedValue([
      { artifactId: 'BC-1', overall: 75, structural: 80, semantic: 70, consistency: 75, boundary: 70 },
    ] as any);
    mockAvgConf.mockReturnValue(75);
    mockGetBaseline.mockResolvedValue(null);
    mockCheckDrift.mockResolvedValue({ changedArtifacts: 0 } as any);
    mockFindOrphans.mockResolvedValue([]);
  });

  describe('getProjectPipeline', () => {
    it('should return pipeline with 7 gates', async () => {
      const pipeline = await getProjectPipeline('001_SOCIAL');

      expect(pipeline.projectId).toBe('001_SOCIAL');
      expect(pipeline.gates).toHaveLength(7);

      const gateIds = pipeline.gates.map((g: any) => g.gateId);
      expect(gateIds).toContain('G0_IDEA_TO_BC');
      expect(gateIds).toContain('G1_BC_TO_SOL');
      expect(gateIds).toContain('G2_SOL_TO_US');
      expect(gateIds).toContain('G3_US_TO_CMP');
      expect(gateIds).toContain('G4_CMP_TO_FN');
      expect(gateIds).toContain('G5_FN_TO_CODE');
      expect(gateIds).toContain('G6_CODE_TO_DEPLOY');
    });

    it('should evaluate G0 based on BC presence', async () => {
      const pipeline = await getProjectPipeline('001_SOCIAL');
      const g0 = pipeline.gates.find((g: any) => g.gateId === 'G0_IDEA_TO_BC');

      expect(g0).toBeDefined();
      // BC exists and has some content, so some checks should pass
      expect(g0!.checks.length).toBeGreaterThan(0);
    });

    it('should include confidence in pipeline', async () => {
      const pipeline = await getProjectPipeline('001_SOCIAL');
      expect(pipeline.overallConfidence).toBeDefined();
      expect(typeof pipeline.overallConfidence).toBe('number');
    });

    it('should reuse one tree and confidence evaluation across validation and gates', async () => {
      await getProjectPipeline('001_SOCIAL');

      expect(mockBuildTree).toHaveBeenCalledOnce();
      expect(mockEvalAll).toHaveBeenCalledOnce();
      expect(mockValidate).toHaveBeenCalledWith('001_SOCIAL', expect.objectContaining({
        tree: TREE_WITH_BC_AND_SOL,
        cacheOnly: true,
        confidenceScores: expect.any(Array),
      }));
    });

    it('should reject unknown or checkless configured gates', async () => {
      invalidateGateCache();
      mockParseYaml.mockReturnValue({ gates: [{ ...GATE_DEFS[0], mandatoryChecks: [] }] });

      await expect(loadGateDefinitions()).rejects.toThrow('has no mandatory checks');
    });
  });

  describe('G6 deployment gate', () => {
    it('should pass only with complete release evidence', async () => {
      const approvedTree = JSON.parse(JSON.stringify(TREE_WITH_BC_AND_SOL));
      const approve = (nodes: any[]) => nodes.forEach((node) => {
        node.status = 'approved';
        approve(node.children);
      });
      approve(approvedTree);
      mockBuildTree.mockResolvedValue(approvedTree);
      mockValidate.mockResolvedValue(Array.from({ length: 25 }, (_, index) => ({
        ruleId: `V-${String(index + 1).padStart(3, '0')}`,
        rule: 'test',
        scope: 'all',
        passed: true,
        affectedArtifacts: [],
      })) as any);
      mockGetBaseline.mockResolvedValue({ projectId: '001_SOCIAL' } as any);

      const result = await evaluateGate('001_SOCIAL', 'G6_CODE_TO_DEPLOY');

      expect(result.status).toBe('passed');
      expect(result.checks).toHaveLength(4);
      expect(result.checks.every((check) => check.passed)).toBe(true);
    });

    it('should fail closed when validation rules are not implemented', async () => {
      mockValidate.mockResolvedValue([]);

      const result = await evaluateGate('001_SOCIAL', 'G6_CODE_TO_DEPLOY');
      const validationCheck = result.checks.find((check) => check.id === 'G6-C3');

      expect(result.status).toBe('failed');
      expect(validationCheck?.passed).toBe(false);
      expect(validationCheck?.details).toContain('V-001');
      expect(validationCheck?.details).toContain('V-025');
    });
  });
});
