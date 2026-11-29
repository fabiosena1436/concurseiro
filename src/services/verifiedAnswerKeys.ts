import type {BankQuestion, Paper} from '../types/catalog';

const CUIDADOR_SOURCE = 'https://ssalto.rj.gov.br/wp-content/uploads/2024/08/PROVA-CUIDADOR-ESCOLAR.pdf';
export const CUIDADOR_KEY_URL = 'https://ssalto.rj.gov.br/wp-content/uploads/2024/08/GABARITO-FINAL-%E2%80%93-NIVEL-MEDIO.pdf';
const CUIDADOR_ANSWERS = 'A E C C E E B A A E D C A C A A D C B E C A E B NULA D D B C C B E B B D C E E B D'.split(' ');
const normalizeOption = (value: string) => value.replace(/^\s*(?:\(?[A-E]\)|[A-E][.)])\s*/i, '').normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\n\s*(?:matemática|conhecimentos específicos)\s*$/i, '').replace(/página\s*\d+/gi, '').replace(/cuidador escolar\s*-\s*1\s*\d+/gi, '').replace(/[^\p{L}\p{N}]+/gu, '');

export function verifiedAnswerForDraft(paper: Paper, question: BankQuestion, originalPaperText: string): {number: string; correctAnswer: number | null; warning: string} | null {
  if (paper.sourceUrl !== CUIDADOR_SOURCE || paper.year !== 2024 || paper.cargo !== 'Cuidador Escolar') return null;
  const markers = [...question.sourceText.matchAll(/\bQuest(?:ã|a)o\s*(\d{1,3})\b/gim)];
  if (markers.length !== 1 || question.format !== 'multiple' || question.options.length !== 5 || question.options.some(option => !option.trim())) return null;
  const number = Number(markers[0][1]);
  const paperMarkers = [...originalPaperText.matchAll(/(?:^|\n)\s*Quest(?:ã|a)o\s*(\d{1,3})\b/gim)];
  const paperIndex = paperMarkers.findIndex(match => Number(match[1]) === number);
  if (paperIndex < 0 || paperMarkers.some((match, index) => index !== paperIndex && Number(match[1]) === number)) return null;
  const originalBlock = originalPaperText.slice(paperMarkers[paperIndex].index, paperMarkers[paperIndex + 1]?.index ?? originalPaperText.length);
  const optionMarkers = [...originalBlock.matchAll(/\(([A-E])\)/g)];
  const sourceMarkers = [...question.sourceText.matchAll(/\(([A-E])\)/g)];
  if (optionMarkers.map(match => match[1]).join('') !== 'ABCDE' || sourceMarkers.map(match => match[1]).join('') !== 'ABCDE') return null;
  for (let index = 0; index < 5; index++) {
    const original = originalBlock.slice(optionMarkers[index].index + 3, optionMarkers[index + 1]?.index ?? originalBlock.length);
    const source = question.sourceText.slice(sourceMarkers[index].index + 3, sourceMarkers[index + 1]?.index ?? question.sourceText.length);
    if (normalizeOption(original) !== normalizeOption(source) || normalizeOption(original) !== normalizeOption(question.options[index])) return null;
  }
  const answer = CUIDADOR_ANSWERS[number - 1];
  if (!answer) return null;
  return {number: String(number).padStart(2, '0'), correctAnswer: answer === 'NULA' ? null : answer.charCodeAt(0) - 65, warning: answer === 'NULA' ? 'Questão anulada no gabarito final oficial; não publicar.' : 'Gabarito final oficial identificado; justificativa ainda não verificada.'};
}
