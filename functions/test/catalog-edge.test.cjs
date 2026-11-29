const {test} = require('node:test');
const assert = require('node:assert/strict');

const core = import('../../supabase/functions/_shared/catalogCore.mjs');

test('filtros do catálogo preservam matéria e busca sem expor rascunhos', async () => {
  const {filterKeys, requestedKeys} = await core;
  const paper = {banca: 'FGV', year: 2025, materias: ['Matemática', 'Português'], title: 'Prova de Analista'};
  assert.ok(filterKeys(paper, 'paper').includes('subject=matemática'));
  assert.ok(filterKeys(paper, 'paper').includes('search=analista'));
  assert.deepEqual(requestedKeys({banca: 'fgv', subject: 'MATEMÁTICA'}), ['banca=fgv', 'subject=matemática']);
  const question = {banca: 'FGV', subject: 'Matemática', topic: 'Porcentagem', text: 'Qual é o valor?'};
  assert.ok(filterKeys(question, 'question').includes('topic=porcentagem'));
  assert.deepEqual(requestedKeys({subject: 'Matemática', topic: 'PORCENTAGEM'}), ['subject=matemática', 'topic=porcentagem']);
});

test('publicação exige gabarito confirmado e PDF da própria prova', async () => {
  const {validPaper, validQuestion} = await core;
  const paper = {title: 'Prova', banca: 'FGV', concurso: 'Exemplo', orgao: 'Órgão', tipo: 'Concurso', cargo: 'Analista', escolaridade: 'Superior', year: 2025, materias: ['Matemática'], pdfPath: 'papers/p1/exam-123.pdf'};
  assert.equal(validPaper(paper), true);
  assert.equal(validPaper({...paper, pdfPath: 'outro.pdf'}), false);
  const question = {paperId: 'p1', text: 'Quanto é 2+2?', sourceText: 'Quanto é 2+2?', subject: 'Matemática', topic: 'Soma', explanation: 'Quatro', format: 'multiple', options: ['3', '4'], correctAnswer: 1, warnings: [], status: 'published'};
  assert.equal(validQuestion(question, true), true);
  assert.equal(validQuestion({...question, correctAnswer: null}, true), false);
  assert.equal(validQuestion({...question, warnings: ['Conferir origem']}, true), false);
});

test('treino em andamento não revela gabarito nem explicação', async () => {
  const {attemptQuestion, visibleAttempt} = await core;
  const snapshot = attemptQuestion({id: 'q1', text: 'Pergunta', contextText: 'Leia o texto base.', options: ['A', 'B'], correctAnswer: 1, explanation: 'Resposta B'});
  const attempt = {status: 'in_progress', snapshot: [snapshot]};
  assert.equal(visibleAttempt(attempt).snapshot[0].contextText, 'Leia o texto base.');
  assert.equal(visibleAttempt(attempt).snapshot[0].correctAnswer, undefined);
  assert.equal(visibleAttempt(attempt).snapshot[0].explanation, undefined);
  assert.equal(visibleAttempt({...attempt, status: 'completed'}).snapshot[0].correctAnswer, 1);
});
