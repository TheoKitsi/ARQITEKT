import { randomUUID } from 'crypto';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { z } from 'zod';
import { config } from '../config.js';
import { sendChatMessage } from './llm.js';
import { evaluateGate, loadPipelineData } from './pipeline.js';
import { buildTree } from './requirements.js';
import { buildArtifactIndex, type IndexedArtifactFile } from './artifactIndex.js';
import { resolveProjectById } from './projects.js';
import { createLogger } from './logger.js';
import type { GateId, Gap, ProbingQuestion, TreeNode } from '../types/project.js';

const log = createLogger('probing');
const severities = ['critical', 'high', 'medium', 'low'] as const;
const findingsSchema = z.object({
  gaps: z.array(z.object({
    description: z.string().trim().min(1),
    severity: z.enum(severities),
    suggestedAgent: z.enum(['socratic', 'devils_advocate', 'constraint', 'example', 'boundary']),
    question: z.string().trim().min(1).optional(),
    options: z.array(z.string().trim().min(1)).max(4).optional(),
  })),
});

const artifactGates: Record<string, GateId> = {
  BC: 'G0_IDEA_TO_BC', SOL: 'G1_BC_TO_SOL', US: 'G2_SOL_TO_US',
  CMP: 'G3_US_TO_CMP', FN: 'G4_CMP_TO_FN',
};

function findArtifact(nodes: TreeNode[], id: string, parent?: TreeNode): { node: TreeNode; parent?: TreeNode } | undefined {
  for (const node of nodes) {
    if (node.id === id) return { node, parent };
    const found = findArtifact(node.children, id, node);
    if (found) return found;
  }
}

function artifactContext(tree: TreeNode[], index: Map<string, IndexedArtifactFile>, id: string) {
  const found = findArtifact(tree, id);
  if (!found) throw Object.assign(new Error(`Artifact "${id}" not found`), { status: 404 });
  const { node, parent } = found;
  return {
    id, type: node.type, title: node.title, parent: parent?.title,
    gate: artifactGates[node.type] ?? ('G5_FN_TO_CODE' as const),
    body: index.get(id)?.body.slice(0, 3000),
    children: node.children.slice(0, 12).map((child) => child.title),
  };
}

async function analyze(projectId: string, artifact: ReturnType<typeof artifactContext>, known: Gap[], withQuestions: boolean) {
  const instructions = await readFile(join(config.hubRoot, 'template/config/prompts/gap-analysis.md'), 'utf8');
  const { content } = await sendChatMessage([
    { role: 'system', content: instructions + (withQuestions
      ? '\nFor each gap include question (one concrete question in the artifact language) and options (0–4 short answer strings).'
      : '') },
    { role: 'user', content: JSON.stringify({ artifact, known: known.map((gap) => gap.description) }) },
  ], undefined, { jsonMode: true, temperature: 0.1, maxTokens: withQuestions ? 1200 : 650, projectId, task: 'probing' });
  return findingsSchema.parse(JSON.parse(content)).gaps.map((finding, i) => {
    const gap: Gap = {
      id: `${artifact.gate}-LLM-${i + 1}`, artifactId: artifact.id,
      description: finding.description, severity: finding.severity,
      suggestedAgent: finding.suggestedAgent, resolved: false,
    };
    return { gap, question: makeQuestion(gap, artifact.id, finding.question, finding.options) };
  });
}

export async function analyzeGaps(projectId: string, artifactId: string): Promise<Gap[]> {
  const tree = await buildTree(projectId);
  const index = await buildArtifactIndex(join(await resolveProjectById(projectId), 'requirements'));
  const findings = await analyze(projectId, artifactContext(tree, index, artifactId), [], false);
  return findings.map(({ gap }) => gap);
}

function makeQuestion(gap: Gap, artifactId: string, text?: string, options: string[] = []): ProbingQuestion {
  return {
    id: `PQ-${randomUUID()}`, agentType: gap.suggestedAgent, gapId: gap.id, artifactId,
    question: text ?? `[${gap.suggestedAgent}] Please clarify: ${gap.description}`,
    options: options.map((label, i) => ({ id: String.fromCharCode(97 + i), label, impact: '' })),
    whyImportant: gap.description, estimatedImpact: gap.severity, canSkip: gap.severity !== 'critical',
    status: 'open', timestamp: new Date().toISOString(),
  };
}

export async function startProbing(projectId: string, artifactId: string): Promise<ProbingQuestion[]> {
  const data = await loadPipelineData(projectId, true);
  const artifact = artifactContext(data.tree, data.artifactIndex, artifactId);
  const gate = await evaluateGate(projectId, artifact.gate, data);
  const known = gate.gaps.filter((gap) => gap.artifactId === artifactId || gap.artifactId === gate.gateId);
  const questions = known.map((gap) => makeQuestion(gap, artifactId));
  const seen = new Set(known.map((gap) => gap.description.toLowerCase()));
  try {
    for (const { gap, question } of await analyze(projectId, artifact, known, true)) {
      const key = gap.description.toLowerCase();
      if (!seen.has(key)) questions.push(question);
      seen.add(key);
    }
  } catch (err) {
    log.warn({ err, artifactId }, 'Semantic probing failed');
    if (!questions.length) throw err;
  }
  return questions.sort((a, b) => severities.indexOf(a.estimatedImpact) - severities.indexOf(b.estimatedImpact))
    .filter((question, i) => question.estimatedImpact === 'critical' || i < 5);
}

export function processAnswer(question: ProbingQuestion, answer: string): ProbingQuestion {
  return { ...question, status: 'answered', answer, timestamp: new Date().toISOString() };
}

export function processSkip(question: ProbingQuestion, reason: string): ProbingQuestion {
  if (!question.canSkip) {
    throw Object.assign(new Error(`Question ${question.id} cannot be skipped (critical)`), { status: 400 });
  }
  return { ...question, status: 'skipped', skipReason: reason, timestamp: new Date().toISOString() };
}
