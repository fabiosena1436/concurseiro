const {test} = require('node:test');
const assert = require('node:assert/strict');

const core = import('../../supabase/functions/_shared/ingestCore.mjs');

test('separa questões marcadas por Questão e preserva as alternativas', async () => {
  const {questionChunks} = await core;
  const text = 'Página 1\nQuestão 1\nEnunciado A\n(A) Alfa\n(B) Beta\nQuestão 2\nEnunciado B\n(A) Um\n(B) Dois\nQuestão 3\nEnunciado C\n(A) Sim\n(B) Não';
  const chunks = questionChunks(text);
  assert.equal(chunks.length, 1);
  assert.match(chunks[0], /Questão 1[\s\S]*\(A\) Alfa[\s\S]*Questão 3/);
});

test('reconhece cadernos FGV numerados apenas por algarismos', async () => {
  const {questionChunks} = await core;
  const text = 'Página 1\nInstruções\nPágina 2\n1\nPrimeira pergunta?\n(A) Um\n(B) Dois\n2\nSegunda pergunta?\n(A) Um\n(B) Dois\nPágina 3\n3\nTerceira pergunta?\n(A) Um\n(B) Dois';
  const chunks = questionChunks(text);
  assert.equal(chunks.length, 1);
  assert.match(chunks[0], /Dados da capa[\s\S]*Instruções/);
  for (const number of [1, 2, 3]) assert.match(chunks[0], new RegExp(`Questão ${number}\\n${number}\\n`));
});

test('recusa um documento sem sequência confiável de questões', async () => {
  const {questionChunks} = await core;
  assert.throws(() => questionChunks('Página 1\n1\nTexto\n7\nTexto\n9\nTexto'), /não apresenta entre 3 e 100/);
});
