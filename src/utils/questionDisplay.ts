import type {BankQuestion} from '../types/catalog';

export function optionText(option: string, index: number): string {
  const letter = String.fromCharCode(65 + index);
  return option.replace(new RegExp(`^\\s*(?:\\(${letter}\\)|${letter}[.)])\\s*`, 'i'), '').trim();
}

export function originalStatement(question: Pick<BankQuestion, 'contextText' | 'sourceText' | 'text'>): string {
  if (question.contextText || !question.sourceText) return '';
  const beforeOptions = question.sourceText.split(/^\s*(?:\([A-E]\)|[A-E][.)])\s+/m)[0]
    .replace(/^\s*Quest[aã]o\s+\d+\s*/i, '').trim();
  return beforeOptions.length > question.text.trim().length + 80 ? beforeOptions : '';
}
