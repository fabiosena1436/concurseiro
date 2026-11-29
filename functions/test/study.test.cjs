const {test} = require('node:test');
const assert = require('node:assert/strict');
const core = import('../../supabase/functions/_shared/studyCore.mjs');

const questions = [
  {id: 'q1', question: 'Primeira?', options: ['A', 'B'], correctAnswer: 1, explanation: 'Porque B.', theory: 'Regra B.', optionComments: ['A não.', 'B sim.'], memoryTip: 'Lembre B.', subject: 'Português', topic: 'Ortografia', difficulty: 'basic', source: 'generated_ai'},
  {id: 'q2', question: 'Segunda?', options: ['A', 'B'], correctAnswer: 0, explanation: 'Porque A.', theory: 'Regra A.', optionComments: ['A sim.', 'B não.'], memoryTip: 'Lembre A.', subject: 'Português', topic: 'Ortografia', difficulty: 'basic', source: 'generated_ai'},
];
const responses = {q1: {selectedAnswer: 1, isCorrect: true, answeredAt: '2026-01-01T00:00:00.000Z', topic: 'Ortografia', difficulty: 'basic'}};
const row = {id: 'session-1', mode: 'exam', status: 'in_progress', questions, responses, config: {}, created_at: '2026-01-01T00:00:00.000Z', marked_for_review: ['q2']};

test('prova em andamento nunca entrega gabarito, explicação ou comentários', async () => {
  const {readSession} = await core;
  const result = readSession(row);
  assert.equal(result.questions[0].correctAnswer, undefined);
  assert.equal(result.questions[0].explanation, undefined);
  assert.equal(result.questions[0].theory, undefined);
  assert.equal(result.questions[0].optionComments, undefined);
  assert.equal(result.feedback, undefined);
  assert.deepEqual(result.markedForReview, ['q2']);
});

test('aprendizado revela somente questões respondidas', async () => {
  const {readSession} = await core;
  const result = readSession({...row, mode: 'learning'});
  assert.equal(result.questions[0].correctAnswer, undefined);
  assert.equal(result.feedback.q1.correctAnswer, 1);
  assert.equal(result.feedback.q2, undefined);
});

test('sessão concluída corrige respostas em branco', async () => {
  const {readSession} = await core;
  const result = readSession({...row, status: 'completed', score: 50});
  assert.equal(result.score, 50);
  assert.equal(result.questions[0].correctAnswer, 1);
  assert.equal(result.questions[1].selectedAnswer, null);
  assert.equal(result.questions[1].isCorrect, false);
});

test('domínio exige respostas e confirmação em outra sessão', async () => {
  const {masteryLevel} = await core;
  assert.equal(masteryLevel([true]), 'insufficient_data');
  assert.equal(masteryLevel([false, false, true, true, false]), 'priority');
  assert.equal(masteryLevel(Array(20).fill(true)), 'good');
  assert.equal(masteryLevel(Array(20).fill(true), 5, [50, 70, 85, 95], 2), 'consolidated');
});

test('normalização evita repetição com acentos e pontuação', async () => {
  const {normalizeQuestion, isLegalSubject} = await core;
  assert.equal(normalizeQuestion('A função da Água?'), normalizeQuestion('a funcao da agua'));
  assert.equal(isLegalSubject('Direito Administrativo'), true);
  assert.equal(isLegalSubject('Matemática'), false);
});

test('dificuldade progressiva sobe após acerto e desce após erro', async () => {
  const {nextProgressiveIndex} = await core;
  const pool = [
    {id: 'q1', difficulty: 'basic'},
    {id: 'q2', difficulty: 'basic'},
    {id: 'q3', difficulty: 'intermediate'},
    {id: 'q4', difficulty: 'advanced'},
  ];
  assert.equal(nextProgressiveIndex(pool, new Set(['q1']), 0, true), 2);
  assert.equal(nextProgressiveIndex(pool, new Set(['q1', 'q3']), 2, false), 1);
  assert.equal(nextProgressiveIndex(pool, new Set(['q1', 'q2', 'q3']), 2, true), 3);
  assert.equal(nextProgressiveIndex(pool, new Set(pool.map(q => q.id)), 3, true), null);
});
