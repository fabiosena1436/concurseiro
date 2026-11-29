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
export const validPaper = p => {
  if (['title', 'banca', 'concurso', 'orgao', 'tipo', 'cargo', 'escolaridade', 'pdfPath'].some(field => !clean(p?.[field], 500)) || !Number.isInteger(p?.year) || p.year < 1900 || p.year > new Date().getFullYear() + 1 || !Array.isArray(p.materias) || !p.materias.length || p.materias.length > 5 || p.materias.some(value => !clean(value))) return false;
  if (!/^papers\/[A-Za-z0-9_-]+\/exam-[A-Za-z0-9_-]+\.pdf$/.test(p.pdfPath)) return false;
  if (p.answerKeyPath && !/^papers\/[A-Za-z0-9_-]+\/answer-[A-Za-z0-9_-]+\.pdf$/.test(p.answerKeyPath)) return false;
  if (p.sourceUrl && !/^https:\/\/[^/]+/i.test(p.sourceUrl)) return false;
  return true;
};
export const validQuestion = (q, publishing) => {
  if (!clean(q?.paperId) || !['multiple', 'true_false'].includes(q.format) || !['draft', 'published', 'archived'].includes(q.status)) return false;
  if (!publishing) return true;
  return Boolean(clean(q.text, 5000) && q.text.length <= 5000 && clean(q.sourceText, 20000) && q.sourceText.length <= 20000 && (!q.contextText || (typeof q.contextText === 'string' && q.contextText.length <= 10000)) && clean(q.subject) && clean(q.topic) && clean(q.explanation, 3000) && q.explanation.length <= 3000 && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 5 && q.options.every(value => typeof value === 'string' && clean(value, 1000) && value.length <= 1000) && (q.format !== 'true_false' || (q.options.length === 2 && q.options[0] === 'Certo' && q.options[1] === 'Errado')) && Number.isInteger(q.correctAnswer) && q.correctAnswer >= 0 && q.correctAnswer < q.options.length && Array.isArray(q.warnings) && !q.warnings.length);
};
export const attemptQuestion = q => ({id: q.id, paperId: q.paperId, contextText: q.contextText || '', text: q.text, options: q.options, correctAnswer: q.correctAnswer, explanation: q.explanation, subject: q.subject, topic: q.topic, banca: q.banca, year: q.year, number: q.number, adapted: q.adapted});
export const visibleAttempt = attempt => attempt.status === 'completed' ? attempt : {...attempt, snapshot: attempt.snapshot.map(({correctAnswer, explanation, ...question}) => question)};
