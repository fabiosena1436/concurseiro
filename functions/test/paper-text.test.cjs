const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync(require('node:path').resolve(__dirname, '../../src/services/paperText.ts'), 'utf8');
const js = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}}).outputText;
const modulePromise = import(`data:text/javascript,${encodeURIComponent(js)}`);

test('ignora capa sem questões e mantém texto base em cada bloco relacionado', async () => {
  const {splitPaperText} = await modulePromise;
  const text = `Página 1\n${'Instruções do candidato. '.repeat(100)}\n\nPágina 2\nLíngua Portuguesa\nO texto seguinte servirá de base para responder às questões de 1 a 3.\n${'Texto de leitura. '.repeat(100)}\nQuestão 01\nEnunciado 1\n(A) Um\n(B) Dois\nQuestão 02\nEnunciado 2\n(A) Um\n(B) Dois\nQuestão 03\nEnunciado 3\n(A) Um\n(B) Dois\nQuestão 04\nMatemática\n(A) Um\n(B) Dois`;
  const chunks = splitPaperText(text);
  assert.ok(chunks.every(chunk => /Questão \d/.test(chunk)));
  assert.ok(chunks[0].startsWith('Texto base para as questões 1 a 3'));
  assert.ok(chunks.at(-1).includes('Questão 04'));
  assert.ok(!chunks.at(-1).includes('Texto de leitura'));
});
