const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');

const source = fs.readFileSync(path.resolve(__dirname, '../../src/services/verifiedAnswerKeys.ts'), 'utf8');
const js = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText;
const modulePromise = import(`data:text/javascript,${encodeURIComponent(js)}`);
const paper = {sourceUrl: 'https://ssalto.rj.gov.br/wp-content/uploads/2024/08/PROVA-CUIDADOR-ESCOLAR.pdf', year: 2024, cargo: 'Cuidador Escolar'};
const question = number => ({sourceText: `Questão ${String(number).padStart(2, '0')}\nEnunciado\n(A) A\n(B) B\n(C) C\n(D) D\n(E) E`, options: ['A', 'B', 'C', 'D', 'E'], format: 'multiple'});

test('usa somente gabarito final da prova correta e preserva a anulação', async () => {
  const {verifiedAnswerForDraft} = await modulePromise;
  assert.equal(verifiedAnswerForDraft(paper, question(1), question(1).sourceText).correctAnswer, 0);
  assert.equal(verifiedAnswerForDraft(paper, question(25), question(25).sourceText).correctAnswer, null);
  assert.match(verifiedAnswerForDraft(paper, question(25), question(25).sourceText).warning, /anulada/);
  assert.equal(verifiedAnswerForDraft(paper, question(40), question(40).sourceText).correctAnswer, 3);
  assert.equal(verifiedAnswerForDraft(paper, {...question(1), options: ['A) A', 'B) B', 'C) C', 'D) D', 'E) E']}, question(1).sourceText).correctAnswer, 0);
  assert.equal(verifiedAnswerForDraft({...paper, year: 2026}, question(1), question(1).sourceText), null);
  assert.equal(verifiedAnswerForDraft(paper, {...question(1), sourceText: 'Questão 01\n(A) A'}, question(1).sourceText), null);
  assert.equal(verifiedAnswerForDraft(paper, {...question(1), options: ['B', 'A', 'C', 'D', 'E']}, question(1).sourceText), null);
});
