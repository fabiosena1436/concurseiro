export function questionChunks(text) {
  const explicit = [...text.matchAll(/^[ \t]*Quest(?:ã|a)o[ \t]*(\d{1,3})\b/gim)];
  let markers = explicit;
  let bareNumbers = false;
  if (markers.length < 3) {
    const bare = [...text.matchAll(/^[ \t]*(\d{1,3})[ \t]*$/gm)];
    let sequence = [];
    for (const marker of bare) {
      const number = Number(marker[1]);
      if (number === 1) sequence = [marker];
      else if (sequence.length && number === Number(sequence.at(-1)[1]) + 1) sequence.push(marker);
    }
    markers = sequence;
    bareNumbers = true;
  }
  if (markers.length < 3 || markers.length > 100) throw new Error('O PDF não apresenta entre 3 e 100 questões numeradas com texto selecionável.');
  const preface = text.slice(0, markers[0].index);
  const cover = preface.trim().slice(0, 3000);
  const lastPage = preface.lastIndexOf('\n\nPágina ');
  const passage = (lastPage >= 0 ? preface.slice(lastPage) : preface).trim().slice(-6000);
  const range = /quest(?:õ|o)es?\s+de\s+(\d{1,3})\s+a\s+(\d{1,3})/i.exec(passage);
  const result = [];
  let chunk = '';
  let count = 0;
  let context = '';
  for (let index = 0; index < markers.length; index++) {
    const number = Number(markers[index][1]);
    const block = `${bareNumbers ? `Questão ${number}\n` : ''}${text.slice(markers[index].index, markers[index + 1]?.index ?? text.length).trim()}`;
    const nextContext = `${index < 4 && cover ? `Dados da capa para identificar a prova (não são questões):\n${cover}\n\n` : ''}${range && number >= Number(range[1]) && number <= Number(range[2]) ? `Texto base para as questões ${range[1]} a ${range[2]} (não é uma questão):\n${passage}\n\n` : ''}`;
    if (nextContext.length + block.length > 14000) throw new Error(`Questão ${number} grande demais para importar automaticamente.`);
    if (chunk && (count >= 4 || chunk.length + block.length + 2 > 11000 || context !== nextContext)) {result.push(chunk.trim()); chunk = ''; count = 0;}
    if (!chunk) {chunk = nextContext; context = nextContext;}
    chunk += `${block}\n\n`; count++;
  }
  if (chunk.trim()) result.push(chunk.trim());
  return result;
}
