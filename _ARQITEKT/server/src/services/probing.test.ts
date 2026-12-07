import { expect, it, vi } from 'vitest';
import { startProbing } from './probing.js';
import { sendChatMessage } from './llm.js';
import { evaluateGate, loadPipelineData } from './pipeline.js';

vi.mock('./llm.js', () => ({ sendChatMessage: vi.fn() }));
vi.mock('./pipeline.js', () => ({ evaluateGate: vi.fn(), loadPipelineData: vi.fn() }));

it('uses one model call, retains every critical gap, and makes critical questions mandatory', async () => {
  vi.mocked(loadPipelineData).mockResolvedValue({
    tree: [{ id: 'BC-1', title: 'Idea', type: 'BC', status: 'draft', children: [] }],
    artifactIndex: new Map(), allScores: [], validationResults: [],
  });
  vi.mocked(evaluateGate).mockResolvedValue({
    gateId: 'G0_IDEA_TO_BC', name: 'BC', from: 'IDEA', to: 'BC', status: 'failed',
    confidence: 0, checks: [], timestamp: '',
    gaps: [{ id: 'known', artifactId: 'BC-1', description: 'Missing scope', suggestedAgent: 'boundary', severity: 'critical', resolved: false }],
  });
  const gaps = Array.from({ length: 5 }, (_, i) => ({
    description: `Decision ${i}`, question: `Question ${i}?`, severity: 'critical', suggestedAgent: 'constraint',
  }));
  vi.mocked(sendChatMessage).mockResolvedValue({ model: 'test', content: JSON.stringify({ gaps }) });
  const questions = await startProbing('demo', 'BC-1');
  expect(loadPipelineData).toHaveBeenCalledWith('demo', true);
  expect(sendChatMessage).toHaveBeenCalledOnce();
  expect(questions).toHaveLength(6);
  expect(questions.every((q) => !q.canSkip)).toBe(true);
});
