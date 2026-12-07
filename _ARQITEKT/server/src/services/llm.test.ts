import { afterEach, expect, it, vi } from 'vitest';
import { sendChatMessage, streamChatMessage } from './llm.js';
import { getUsageSummary } from './telemetry.js';

vi.mock('fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue(`
llm:
  provider: openai
  model: primary
  api_key_env: TEST_LLM_KEY
  max_tokens: 100
  endpoint: https://primary.invalid
  fallback:
    - provider: github
      model: secondary
      api_key_env: TEST_LLM_KEY
      endpoint: https://fallback.invalid
`),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('rejects over-budget required input without a provider request', async () => {
  vi.stubEnv('TEST_LLM_KEY', 'test');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(sendChatMessage([{ role: 'user', content: 'x'.repeat(801) }])).rejects.toMatchObject({ status: 413 });
  expect(fetch).not.toHaveBeenCalled();
});

it.each([true, false])('records streaming usage by task and project (provider reports usage: %s)', async (reported) => {
  vi.stubEnv('TEST_LLM_KEY', 'test');
  const projectId = `project-${reported}`;
  const events = [
    { choices: [{ delta: { content: 'Test' } }] },
    ...(reported ? [{ choices: [], usage: { prompt_tokens: 13, completion_tokens: 4 } }] : []),
  ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    .mockResolvedValueOnce(new Response(`${events}data: [DONE]\n\n`));
  vi.stubGlobal('fetch', fetch);
  let output = '';
  for await (const chunk of streamChatMessage([{ role: 'user', content: 'Test' }], 'primary', { projectId, task: 'chat' })) {
    output += chunk.delta;
  }
  expect(output).toBe('Test');
  expect(fetch.mock.calls.map(([, request]) => JSON.parse(request.body).model)).toEqual(['primary', 'secondary']);
  expect(getUsageSummary(undefined, projectId)).toMatchObject({
    totalCalls: 1, estimatedCalls: reported ? 0 : 1,
    byTask: { chat: { promptTokens: reported ? 13 : 1, completionTokens: reported ? 4 : 1 } },
  });
});
