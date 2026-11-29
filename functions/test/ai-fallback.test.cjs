const {test} = require('node:test');
const assert = require('node:assert/strict');

globalThis.Deno = {env: {get: name => ({GEMINI_API_KEY: 'gemini-test', GROQ_API_KEY: 'groq-test', OPENROUTER_API_KEY: 'openrouter-test', STUDY_AI_PROVIDER: 'gemini'})[name]}};
const ai = import('../../supabase/functions/_shared/ai.mjs');

test('troca para outra IA configurada quando a primeira atinge a cota', async () => {
  const {aiJsonWithFallback} = await ai;
  const called = [];
  const result = await aiJsonWithFallback('questões', async provider => {
    called.push(provider);
    if (provider === 'gemini') throw Object.assign(new Error('limit'), {status: 429});
    return {questions: [{text: 'Questão'}]};
  });
  assert.deepEqual(called, ['gemini', 'groq']);
  assert.equal(result.provider, 'groq');
});

test('não chama uma terceira IA depois de obter resposta válida', async () => {
  const {aiJsonWithFallback} = await ai;
  const called = [];
  await aiJsonWithFallback('questões', async provider => {
    called.push(provider);
    if (provider !== 'openrouter') throw Object.assign(new Error('unavailable'), {status: 503});
    return {questions: []};
  });
  assert.deepEqual(called, ['gemini', 'groq', 'openrouter']);
});

test('sinaliza cota esgotada somente quando todas as IAs atingem o limite', async () => {
  const {aiJsonWithFallback} = await ai;
  await assert.rejects(aiJsonWithFallback('questões', async () => {
    throw Object.assign(new Error('limit'), {status: 429});
  }), error => error.quotaExhausted === true);
  await assert.rejects(aiJsonWithFallback('questões', async provider => {
    throw Object.assign(new Error('failure'), {status: provider === 'groq' ? 503 : 429});
  }), error => error.quotaExhausted === false);
});
