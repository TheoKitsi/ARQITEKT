import { Router } from 'express';
import { sendChatMessage, streamChatMessage, listModels, getLLMConfig } from '../services/llm.js';
import { validate, chatSendSchema } from '../middleware/validation.js';
import { getProjectPipeline } from '../services/pipeline.js';
import type { ChatMessage } from '../types/project.js';

export const chatRouter = Router();

/**
 * Build a pipeline-aware system context for LLM conversations.
 * When a projectId is provided, includes pipeline status as context.
 */
async function buildPipelineContext(projectId?: string): Promise<string> {
  if (!projectId) return '';

  try {
    const pipeline = await getProjectPipeline(projectId);
    const gates = pipeline.gates.map((g) => `${g.gateId.split('_')[0]} ${g.status} ${g.confidence}% (${g.gaps.length} gaps)`);
    return `\nProject ${projectId}: ${pipeline.overallConfidence}%. ${gates.join('; ')}`;
  } catch {
    return '';
  }
}

async function prepareChat(body: { projectId?: string; context?: string; message: string }) {
  const { message, context = '' } = body;
  const mentioned = /project[:\s]+([\w-]+)/i.exec(context) ?? /project[:\s]+([\w-]+)/i.exec(message);
  const projectId = body.projectId ?? mentioned?.[1];
  const needsPipeline = mentioned || /\b(pipeline|gates?|status|konfidenz|confidence|lücken|gaps)\b/i.test(message);
  const system = context + (needsPipeline ? await buildPipelineContext(projectId) : '');
  const messages: ChatMessage[] = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content: message });
  return { messages, projectId };
}

// GET /api/chat/config
chatRouter.get('/config', async (_req, res, next) => {
  try {
    res.json(await getLLMConfig());
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/send
chatRouter.post('/send', validate(chatSendSchema), async (req, res, next) => {
  try {
    const { messages, projectId } = await prepareChat(req.body);
    const result = await sendChatMessage(messages, req.body.model, { projectId, task: 'chat' });

    res.json({
      id: `msg-${Date.now()}`,
      role: 'assistant',
      content: result.content,
      model: result.model,
      timestamp: Date.now(),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/chat/models
chatRouter.get('/models', async (_req, res, next) => {
  try {
    const models = await listModels();
    res.json(models);
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/stream — Server-Sent Events streaming endpoint
chatRouter.post('/stream', validate(chatSendSchema), async (req, res) => {
  const { messages, projectId } = await prepareChat(req.body);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    for await (const chunk of streamChatMessage(messages, req.body.model, { projectId, task: 'chat' })) {
      if (req.socket.destroyed) break;
      const payload = JSON.stringify({
        delta: chunk.delta,
        model: chunk.model,
        done: chunk.done,
      });
      res.write(`data: ${payload}\n\n`);
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Stream failed';
    res.write(`data: ${JSON.stringify({ error: errorMsg, done: true })}\n\n`);
  }

  res.end();
});
