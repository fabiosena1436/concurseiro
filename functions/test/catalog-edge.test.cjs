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

test('revisão aceita as alternativas reais e só remove avisos informativos conhecidos', async () => {
  const {questionPublicationIssues, reviewWarnings, paperPublicationIssues} = await core;
  const question = {paperId: 'p1', text: 'Quanto é 2+2?', sourceText: 'Quanto é 2+2?', subject: 'Matemática', topic: 'Soma', explanation: 'Quatro', format: 'multiple', options: ['1', '2', '3', '4'], correctAnswer: 3, warnings: []};
  const warnings = ['Gabarito e justificativa ainda não verificados.', 'Gabarito final oficial identificado; justificativa ainda não verificada.', 'Confira a figura no PDF.'];
  assert.deepEqual(reviewWarnings(warnings), ['Confira a figura no PDF.']);
  assert.deepEqual(questionPublicationIssues(question), []);
  assert.match(questionPublicationIssues({...question, correctAnswer: 4}).join(' '), /gabarito/);
  assert.match(questionPublicationIssues({...question, warnings: reviewWarnings(warnings)}).join(' '), /avisos/);
  assert.match(questionPublicationIssues({...question, topic: 'A confirmar'}).join(' '), /assunto/);

  const paper = {id: 'p1', title: 'Prova', banca: 'FGV', concurso: 'Exemplo', orgao: 'Órgão', tipo: 'Concurso', cargo: 'Analista', escolaridade: 'Superior', year: 2025, materias: ['Matemática'], pdfPath: 'papers/p1/exam-123.pdf', rightsConfirmed: true};
  assert.deepEqual(paperPublicationIssues(paper), []);
  assert.match(paperPublicationIssues({...paper, pdfPath: 'papers/p2/exam-123.pdf'}).join(' '), /PDF desta prova/);
  assert.match(paperPublicationIssues({...paper, rightsConfirmed: false}).join(' '), /direito/);
});

test('treino em andamento não revela gabarito nem explicação', async () => {
  const {attemptQuestion, visibleAttempt} = await core;
  const snapshot = attemptQuestion({id: 'q1', text: 'Pergunta', sourceText: 'Pergunta original', contextText: 'Leia o texto base.', options: ['A', 'B'], correctAnswer: 1, explanation: 'Resposta B'});
  const attempt = {status: 'in_progress', snapshot: [snapshot]};
  assert.equal(visibleAttempt(attempt).snapshot[0].contextText, 'Leia o texto base.');
  assert.equal(visibleAttempt(attempt).snapshot[0].sourceText, 'Pergunta original');
  assert.equal(visibleAttempt(attempt).snapshot[0].correctAnswer, undefined);
  assert.equal(visibleAttempt(attempt).snapshot[0].explanation, undefined);
  assert.equal(visibleAttempt({...attempt, status: 'completed'}).snapshot[0].correctAnswer, 1);
});
