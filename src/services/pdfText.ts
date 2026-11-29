import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MAX_TEXT = 180000;
const MAX_PAGES = 250;

export async function extractPaperPdfText(file: File, onProgress?: (page: number, total: number) => void): Promise<string> {
  if (!file.name.toLowerCase().endsWith('.pdf') || file.size < 5 || file.size > 20 * 1024 * 1024) {
    throw new Error('Selecione um PDF de até 20 MB.');
  }
  const loading = pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer())});
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > MAX_PAGES) throw new Error('Este PDF tem mais de 250 páginas. Separe a prova em um arquivo menor.');
    const pages: string[] = [];
    let size = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      onProgress?.(pageNumber, pdf.numPages);
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let current = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        current += `${item.str} `;
        if (item.hasEOL) {lines.push(current.trim()); current = '';}
      }
      if (current.trim()) lines.push(current.trim());
      const text = `Página ${pageNumber}\n${lines.filter(Boolean).join('\n')}`;
      size += text.length + 2;
      if (size > MAX_TEXT) throw new Error('O texto extraído passou de 180 mil caracteres. Divida o PDF em partes menores.');
      pages.push(text);
    }
    const result = pages.join('\n\n').trim();
    if (result.replace(/Página \d+/g, '').trim().length < 20) throw new Error('Este PDF não contém texto selecionável. Para provas digitalizadas, cole o texto reconhecido por OCR na aba Questões.');
    return result;
  } finally {
    await loading.destroy();
  }
}
