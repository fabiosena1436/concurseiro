const MAX_CHUNK = 10000;
const MAX_PAPER = 180000;

export function splitPaperText(input: string): string[] {
  const text = input.trim();
  if (text.length < 20) throw new Error('Cole o texto da prova antes de importar.');
  if (text.length > MAX_PAPER) throw new Error('O texto excede 180 mil caracteres. Divida a prova em duas importações.');
  const markers = [...text.matchAll(/(?:^|\n)\s*Quest(?:ã|a)o\s*(\d{1,3})\b/gim)].map(match => ({index: match.index + (match[0].startsWith('\n') ? 1 : 0), number: Number(match[1])}));
  if (markers.length >= 2) {
    const introduction = text.slice(0, markers[0].index);
    const lastPage = introduction.lastIndexOf('\n\nPágina ');
    const passage = (lastPage >= 0 ? introduction.slice(lastPage) : introduction).trim().slice(-6000);
    const range = /quest(?:õ|o)es?\s+de\s+(\d{1,3})\s+a\s+(\d{1,3})/i.exec(passage);
    const shared = range && Number(range[1]) <= Number(range[2]) ? passage : '';
    const blocks = markers.map((marker, index) => ({number: marker.number, text: text.slice(marker.index, markers[index + 1]?.index ?? text.length).trim()}));
    const result: string[] = [];
    let chunk = '';
    let context = '';
    let count = 0;
    for (const block of blocks) {
      const nextContext = shared && range && block.number >= Number(range[1]) && block.number <= Number(range[2]) ? `Texto base para as questões ${range[1]} a ${range[2]} (não é uma questão):\n${shared}\n\n` : '';
      if (nextContext.length + block.text.length > 18000) throw new Error(`A questão ${block.number} é longa demais para a importação. Separe-a manualmente.`);
      if (chunk && (context !== nextContext || chunk.length + block.text.length + 2 > MAX_CHUNK || count >= 6)) {
        result.push(chunk.trim()); chunk = ''; count = 0;
      }
      if (!chunk) {chunk = nextContext; context = nextContext;}
      chunk += `${block.text}\n\n`;
      count++;
    }
    if (chunk.trim()) result.push(chunk.trim());
    return result;
  }
  const paragraphs = text.split(/(?=\n\s*(?:QUEST(?:Ã|A)O\s*\d{1,3}|\d{1,3}\s*[.)-]\s))/i);
  const chunks: string[] = [];
  let current = '';
  let questionCount = 0;
  for (const paragraph of paragraphs) {
    if (paragraph.length > MAX_CHUNK) {
      throw new Error('Há um trecho com mais de 10 mil caracteres sem início de questão identificado. Separe esse trecho manualmente para evitar cortar uma questão ao meio.');
    }
    const beginsQuestion = /^\n\s*(?:QUEST(?:Ã|A)O\s*\d{1,3}|\d{1,3}\s*[.)-]\s)/i.test(paragraph);
    if ((current.length + paragraph.length > MAX_CHUNK || questionCount >= 10) && current.trim()) {
      chunks.push(current.trim());
      current = '';
      questionCount = 0;
    }
    current += paragraph;
    if (beginsQuestion) questionCount++;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}
