export const clean = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';
export const canonical = value => String(value ?? '').trim().toLocaleLowerCase('pt-BR');
export const taxonomyKeys = ['bancas', 'concursos', 'orgaos', 'tipos', 'cargos', 'escolaridades', 'materias', 'assuntos'];
export const emptyTaxonomy = () => Object.fromEntries(taxonomyKeys.map(key => [key, []]));
const titleWords = value => [...new Set(canonical(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(word => word.length >= 2))].slice(0, 8);
const key = (field, value) => `${field}=${canonical(value)}`;
export const filterKeys = (item, kind) => {
  const values = {...item, subject: kind === 'paper' ? item.materias : item.subject};
  const keys = [];
  for (const field of ['banca', 'tipo', 'orgao', 'cargo', 'escolaridade', 'year', 'subject', 'topic', 'paperId']) {
    const entry = values[field];
    for (const value of Array.isArray(entry) ? entry : [entry]) if (canonical(value)) keys.push(key(field, value));
  }
  for (const word of titleWords(kind === 'paper' ? item.title : item.text)) keys.push(key('search', word));
  return [...new Set(keys)];
};
export const requestedKeys = filters => {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return [];
  return Object.entries(filters).filter(([field, value]) => ['banca', 'tipo', 'orgao', 'cargo', 'escolaridade', 'year', 'subject', 'topic', 'paperId', 'search'].includes(field) && canonical(value)).map(([field, value]) => key(field, field === 'search' ? titleWords(value)[0] ?? '' : value));
};
const paperFields = {title: 'Título', banca: 'Banca', concurso: 'Concurso', orgao: 'Órgão', tipo: 'Tipo de concurso', cargo: 'Cargo', escolaridade: 'Escolaridade'};
const pendingValue = value => !clean(value) || ['a confirmar', 'a identificar'].includes(canonical(value));
const paperIssues = (paper, publishing) => {
  const p = paper ?? {};
  const issues = [];
  const missing = Object.entries(paperFields).filter(([field]) => publishing ? pendingValue(p[field]) : !clean(p[field])).map(([, label]) => label);
  if (missing.length) issues.push(`Preencha os dados da prova: ${missing.join(', ')}.`);
  if (!Number.isInteger(p.year) || p.year < 1900 || p.year > new Date().getFullYear() + 1) issues.push('Informe um ano de prova válido.');
  if (!Array.isArray(p.materias) || !p.materias.length || p.materias.length > 5 || p.materias.some(value => publishing ? pendingValue(value) : !clean(value))) issues.push('Informe de uma a cinco matérias da prova.');
  if (typeof p.pdfPath !== 'string' || !/^papers\/[A-Za-z0-9_-]+\/exam-[A-Za-z0-9_-]+\.pdf$/.test(p.pdfPath) || (p.id && !p.pdfPath.startsWith(`papers/${p.id}/`))) issues.push('Anexe o PDF desta prova.');
  if (p.answerKeyPath && (typeof p.answerKeyPath !== 'string' || !/^papers\/[A-Za-z0-9_-]+\/answer-[A-Za-z0-9_-]+\.pdf$/.test(p.answerKeyPath) || (p.id && !p.answerKeyPath.startsWith(`papers/${p.id}/`)))) issues.push('Anexe um PDF de gabarito associado a esta prova.');
  if (p.sourceUrl && !/^https:\/\/[^/]+/i.test(p.sourceUrl)) issues.push('Use um endereço HTTPS para a fonte original.');
  if (publishing && p.rightsConfirmed !== true) issues.push('Confirme o direito de disponibilizar o PDF.');
  return issues;
};
export const validPaper = paper => paperIssues(paper, false).length === 0;
export const paperPublicationIssues = paper => paperIssues(paper, true);

const informationalWarnings = new Set(['Gabarito e justificativa ainda não verificados.', 'Gabarito final oficial identificado; justificativa ainda não verificada.']);
export const reviewWarnings = warnings => Array.isArray(warnings)
  ? warnings.filter(value => !informationalWarnings.has(value))
  : warnings == null ? [] : ['Os avisos armazenados precisam ser revisados.'];

export const questionPublicationIssues = question => {
  const q = question ?? {};
  const issues = [];
  if (!clean(q.paperId)) issues.push('Selecione a prova de origem.');
  if (!clean(q.text) || q.text.length > 5000) issues.push('Informe o enunciado revisado com até 5.000 caracteres.');
  if (!clean(q.sourceText) || q.sourceText.length > 20000) issues.push('Informe o trecho original com até 20.000 caracteres.');
  if (q.contextText && (typeof q.contextText !== 'string' || q.contextText.length > 10000)) issues.push('Limite o texto de apoio a 10.000 caracteres.');
  if (pendingValue(q.subject)) issues.push('Confirme a matéria.');
  if (pendingValue(q.topic)) issues.push('Confirme o assunto.');
  const options = Array.isArray(q.options) ? q.options : [];
  if (q.format === 'true_false') {
    if (options.length !== 2 || options[0] !== 'Certo' || options[1] !== 'Errado') issues.push('Use as opções Certo e Errado, nessa ordem.');
  } else if (q.format !== 'multiple' || options.length < 2 || options.length > 5 || options.some(value => !clean(value) || value.length > 1000)) {
    issues.push('Informe de duas a cinco alternativas completas, com até 1.000 caracteres cada.');
  }
  if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer >= options.length || !clean(options[q.correctAnswer])) issues.push('Confirme o gabarito entre as alternativas disponíveis.');
  if (!clean(q.explanation) || q.explanation.length > 3000) issues.push('Informe uma justificativa com até 3.000 caracteres.');
  if (q.warnings != null && (!Array.isArray(q.warnings) || q.warnings.length)) issues.push('Resolva os avisos de revisão antes de publicar.');
  return issues;
};
export const validQuestion = (q, publishing) => {
  if (!clean(q?.paperId) || !['multiple', 'true_false'].includes(q.format) || !['draft', 'published', 'archived'].includes(q.status)) return false;
  return !publishing || questionPublicationIssues(q).length === 0;
};
export const attemptQuestion = q => ({id: q.id, paperId: q.paperId, sourceText: q.sourceText || '', contextText: q.contextText || '', text: q.text, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, subject: q.subject, topic: q.topic, banca: q.banca, year: q.year, number: q.number, adapted: q.adapted});
export const visibleAttempt = attempt => attempt.status === 'completed' ? attempt : {...attempt, snapshot: attempt.snapshot.map(({correctAnswer, explanation, ...question}) => question)};
