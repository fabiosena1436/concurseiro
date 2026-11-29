import {createClient} from 'npm:@supabase/supabase-js@2';
import {createRemoteJWKSet, jwtVerify} from 'npm:jose@6';
import * as pdfjs from 'npm:pdfjs-dist@6.5.438/legacy/build/pdf.mjs';
import {aiJsonWithFallback} from '../_shared/ai.mjs';
import {clean, filterKeys} from '../_shared/catalogCore.mjs';

type Data = Record<string, any>;
const projectId = 'simulado-concurso-ia';
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const domains = ['gov.br', 'edu.br', 'cebraspe.org.br', 'conhecimento.fgv.br', 'vunesp.com.br', 'institutoaocp.org.br'];
const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS'};
const env = (name: string) => Deno.env.get(name) || '';
const now = () => new Date().toISOString();
const response = (data: unknown, status = 200) => new Response(JSON.stringify({data}), {status, headers: {'Content-Type': 'application/json', ...cors}});
const checked = <T>(result: {data: T | null; error: {message: string} | null}): T => {if (result.error) throw new Error(result.error.message); return result.data as T;};
const db = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default, {auth: {persistSession: false, autoRefreshToken: false}});
const hash = async (value: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const equal = (a: string, b: string) => {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let difference = 0;
  for (let index = 0; index < x.length; index++) difference |= x[index] ^ y[index];
  return difference === 0;
};
const officialPdf = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) && /\.pdf$/i.test(url.pathname);
  } catch {return false;}
};

async function adminUid(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  try {
    const {payload} = await jwtVerify(token, jwks, {issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, algorithms: ['RS256']});
    return payload.admin === true && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {return null;}
}

async function downloadPdf(url: string): Promise<Uint8Array> {
  if (!officialPdf(url)) throw new Error('Somente PDFs HTTPS de fontes oficiais entram na importação automática.');
  let current = url;
  let result: Response | null = null;
  for (let redirect = 0; redirect < 4; redirect++) {
    result = await fetch(current, {redirect: 'manual', signal: AbortSignal.timeout(25000)});
    if (![301, 302, 303, 307, 308].includes(result.status)) break;
    const location = result.headers.get('location');
    if (!location) throw new Error('Redirecionamento sem destino.');
    current = new URL(location, current).toString();
    if (!officialPdf(current)) throw new Error('Redirecionamento para fonte não autorizada.');
  }
  if (!result || !result.ok || !officialPdf(current)) throw new Error(`PDF indisponível (HTTP ${result?.status ?? 0}).`);
  if (Number(result.headers.get('content-length') || 0) > 20 * 1024 * 1024) throw new Error('PDF maior que 20 MB.');
  const reader = result.body?.getReader();
  if (!reader) throw new Error('PDF sem conteúdo.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 20 * 1024 * 1024) {await reader.cancel(); throw new Error('PDF maior que 20 MB.');}
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {bytes.set(chunk, offset); offset += chunk.length;}
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('O link não contém um PDF válido.');
  return bytes;
}

async function extractText(bytes: Uint8Array) {
  const loading = pdfjs.getDocument({data: bytes});
  try {
    const document = await loading.promise;
    if (document.numPages > 100) throw new Error('Prova com mais de 100 páginas; requer análise manual.');
    const pages: string[] = [];
    let length = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let current = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        current += `${item.str} `;
        if (item.hasEOL) {lines.push(current.trim()); current = '';}
      }
      if (current.trim()) lines.push(current.trim());
      const text = `Página ${number}\n${lines.filter(Boolean).join('\n')}`;
      length += text.length + 2;
      if (length > 150000) throw new Error('Texto da prova acima do limite de processamento automático.');
      pages.push(text);
    }
    return pages.join('\n\n');
  } finally {await loading.destroy();}
}

function questionChunks(text: string): string[] {
  const markers = [...text.matchAll(/(?:^|\n)\s*Quest(?:ã|a)o\s*(\d{1,3})\b/gim)];
  if (markers.length < 3 || markers.length > 100) throw new Error('O PDF não apresenta entre 3 e 100 questões numeradas com texto selecionável.');
  const preface = text.slice(0, markers[0].index);
  const lastPage = preface.lastIndexOf('\n\nPágina ');
  const passage = (lastPage >= 0 ? preface.slice(lastPage) : preface).trim().slice(-6000);
  const range = /quest(?:õ|o)es?\s+de\s+(\d{1,3})\s+a\s+(\d{1,3})/i.exec(passage);
  const result: string[] = [];
  let chunk = '';
  let count = 0;
  let context = '';
  for (let index = 0; index < markers.length; index++) {
    const number = Number(markers[index][1]);
    const block = text.slice(markers[index].index, markers[index + 1]?.index ?? text.length).trim();
    const nextContext = range && number >= Number(range[1]) && number <= Number(range[2]) ? `Texto base para as questões ${range[1]} a ${range[2]} (não é uma questão):\n${passage}\n\n` : '';
    if (nextContext.length + block.length > 14000) throw new Error(`Questão ${number} grande demais para importar automaticamente.`);
    if (chunk && (count >= 4 || chunk.length + block.length + 2 > 11000 || context !== nextContext)) {result.push(chunk.trim()); chunk = ''; count = 0;}
    if (!chunk) {chunk = nextContext; context = nextContext;}
    chunk += `${block}\n\n`; count++;
  }
  if (chunk.trim()) result.push(chunk.trim());
  return result;
}

async function startJob(client: ReturnType<typeof db>, candidate: Data) {
  const bytes = await downloadPdf(candidate.url);
  const text = await extractText(bytes);
  const chunks = questionChunks(text);
  const paperId = crypto.randomUUID();
  const pdfPath = `papers/${paperId}/exam-${crypto.randomUUID()}.pdf`;
  checked(await client.storage.from('catalog-pdfs').upload(pdfPath, bytes, {contentType: 'application/pdf', upsert: false}));
  const title = clean(candidate.title, 200) || 'Prova a identificar';
  const year = Number.isInteger(candidate.year) && candidate.year >= 1900 && candidate.year <= new Date().getFullYear() + 1 ? candidate.year : new Date().getFullYear();
  const paper = {id: paperId, title, year, banca: clean(candidate.banca) || 'A confirmar', concurso: title, orgao: clean(candidate.orgao) && !String(candidate.orgao).includes('.') ? clean(candidate.orgao) : 'A confirmar', tipo: 'Concurso público', cargo: clean(candidate.cargo) || 'A confirmar', escolaridade: 'A confirmar', materias: ['A confirmar'], pdfPath, sourceUrl: candidate.url, attribution: `Fonte: ${new URL(candidate.url).hostname}`, notes: 'Importação automática. Confira ano, dados da prova, gabarito, questões e direitos antes de publicar.', rightsConfirmed: false, status: 'draft', createdAt: now(), updatedAt: now()};
  checked(await client.from('catalog_papers').insert({id: paperId, data: paper, status: 'draft', identity_key: await hash(candidate.url), filter_keys: filterKeys(paper, 'paper')}));
  const job = {id: candidate.id, paper_id: paperId, title, url: candidate.url, chunks, status: 'extracting', next_chunk: 0, question_count: 0, updated_at: now()};
  checked(await client.from('ingest_jobs').insert(job));
  return job;
}

async function processChunk(client: ReturnType<typeof db>, job: Data) {
  const chunks = job.chunks as string[];
  const index = Number(job.next_chunk);
  if (!Array.isArray(chunks) || typeof chunks[index] !== 'string') throw new Error('Bloco de prova indisponível.');
  const raw = chunks[index];
  const prompt = `Extraia questões desta prova para rascunhos privados. Preserve literalmente enunciados e alternativas; não resuma nem reescreva. Não invente gabarito ou justificativa. Ignore cabeçalhos, números de página e o texto base como questão. Para cada questão forneça number, sourceText (questão original completa), text (enunciado sem alternativas), options (A a E, sem trocar ordem), format (multiple ou true_false), subject, topic e warnings (imagem, fórmula, tabela, trecho ilegível ou dúvida). Se houver texto base, não o misture às alternativas. Extraia paper (banca, concurso, orgao, cargo, escolaridade, materias, year) apenas quando explícito. JSON {"paper":{},"questions":[...]}. Texto:\n${raw}`;
  const {data, provider} = await aiJsonWithFallback(prompt);
  const expected = [...raw.matchAll(/(?:^|\n)\s*Quest(?:ã|a)o\s*(\d{1,3})\b/gim)].map(match => Number(match[1]));
  if (!Array.isArray(data?.questions) || data.questions.length !== expected.length || expected.length > 4) throw new Error('A IA não extraiu todas as questões deste bloco.');
  const actual = data.questions.map((item: Data) => {
    const markers = [...clean(item.sourceText, 20000).matchAll(/\bQuest(?:ã|a)o\s*(\d{1,3})\b/gim)];
    return markers.length === 1 ? Number(markers[0][1]) : 0;
  });
  if (actual.some((number: number, itemIndex: number) => number !== expected[itemIndex])) throw new Error('A numeração extraída não coincide com a prova.');
  const paperRow = checked(await client.from('catalog_papers').select('data').eq('id', job.paper_id).single()) as Data;
  const paper = paperRow.data;
  const contextText = /Texto base para as questões[^:]*:\n([\s\S]*?)(?=\n\s*Quest(?:ã|a)o\s*\d+)/i.exec(raw)?.[1]?.trim().slice(0, 10000) ?? '';
  for (let itemIndex = 0; itemIndex < data.questions.length; itemIndex++) {
    const item = data.questions[itemIndex];
    const original = clean(item.sourceText, 20000);
    const numberMarkers = [...original.matchAll(/\bQuest(?:ã|a)o\s*(\d{1,3})\b/gim)];
    const number = numberMarkers.length === 1 ? numberMarkers[0][1].padStart(2, '0') : '';
    const id = `${job.id.slice(0, 30)}-${index}-${itemIndex}`;
    const warnings = Array.isArray(item.warnings) ? item.warnings.map((value: unknown) => clean(value)).filter(Boolean) : [];
    warnings.push('Gabarito e justificativa ainda não verificados.');
    if (!number) warnings.push('Número da questão não confirmado.');
    if (/\b(imagem|figura|gráfico|tabela)\b/i.test(original)) warnings.push('Confira a imagem, figura, gráfico ou tabela no PDF original.');
    const question = {id, paperId: job.paper_id, number, sourceText: original || raw, contextText, text: clean(item.text, 20000), options: Array.isArray(item.options) ? item.options.slice(0, 5).map((value: unknown) => clean(value, 4000)) : [], format: item.format === 'true_false' ? 'true_false' : 'multiple', subject: clean(item.subject) || 'A confirmar', topic: clean(item.topic) || 'A confirmar', correctAnswer: null, explanation: '', warnings, adapted: false, status: 'draft', version: 1, banca: paper.banca, year: paper.year, concurso: paper.concurso, tipo: paper.tipo, orgao: paper.orgao, cargo: paper.cargo, escolaridade: paper.escolaridade, createdAt: now(), updatedAt: now()};
    checked(await client.from('catalog_questions').upsert({id, paper_id: job.paper_id, data: question, status: 'draft', identity_key: await hash(`${job.paper_id}|${number || question.text}`), filter_keys: filterKeys(question, 'question'), version: 1}, {onConflict: 'id', ignoreDuplicates: true}));
  }
  const countResult = await client.from('catalog_questions').select('id', {count: 'exact', head: true}).eq('paper_id', job.paper_id);
  if (countResult.error) throw countResult.error;
  const nextChunk = index + 1;
  const ready = nextChunk >= chunks.length;
  checked(await client.from('ingest_jobs').update({next_chunk: nextChunk, question_count: countResult.count ?? 0, provider, status: ready ? 'ready' : 'extracting', updated_at: now()}).eq('id', job.id));
  if (ready) {
    const control = checked(await client.from('ingest_control').select('*').eq('id', true).single()) as Data;
    const completed = control.completed_in_cycle + 1;
    checked(await client.from('ingest_control').update({completed_in_cycle: completed, phase: completed >= control.max_papers_per_cycle ? 'awaiting_review' : 'running', updated_at: now()}).eq('id', true));
  }
  return {paperId: job.paper_id, chunk: nextChunk, totalChunks: chunks.length, questions: countResult.count ?? 0, provider, ready};
}

async function work() {
  const client = db();
  const control = checked(await client.from('ingest_control').select('*').eq('id', true).single()) as Data;
  if (!control.enabled || control.phase !== 'running') return {skipped: control.phase};
  const time = now();
  const claim = checked(await client.from('ingest_control').update({lease_until: new Date(Date.now() + 180000).toISOString(), last_run_at: time}).eq('id', true).eq('phase', 'running').or(`lease_until.is.null,lease_until.lt.${time}`).select().maybeSingle()) as Data | null;
  if (!claim) return {skipped: 'busy'};
  try {
    let job = checked(await client.from('ingest_jobs').select('*').eq('status', 'extracting').order('created_at').limit(1).maybeSingle()) as Data | null;
    if (!job) {
      const candidates = checked(await client.from('source_candidates').select('*').eq('status', 'pending').order('discovered_at').limit(100)) as Data[];
      const jobs = checked(await client.from('ingest_jobs').select('id').in('id', candidates.map(candidate => candidate.id).length ? candidates.map(candidate => candidate.id) : ['none'])) as Data[];
      const used = new Set(jobs.map(item => item.id));
      const candidate = candidates.find(item => !used.has(item.id) && officialPdf(item.url) && !/gabarito|resultado|edital/i.test(`${item.title} ${item.url}`));
      if (!candidate) {
        const ready = checked(await client.from('ingest_jobs').select('id').eq('status', 'ready').limit(1)) as Data[];
        if (ready.length) checked(await client.from('ingest_control').update({phase: 'awaiting_review', updated_at: now()}).eq('id', true));
        return {skipped: ready.length ? 'awaiting-review' : 'no-official-pdf'};
      }
      try {job = await startJob(client, candidate);}
      catch (cause) {
        const issue = clean(cause instanceof Error ? cause.message : String(cause), 500);
        const skipped = /Somente PDFs HTTPS|PDF maior|não contém um PDF válido|não apresenta entre|mais de 100 páginas|acima do limite|grande demais|Redirecionamento para fonte não autorizada/i.test(issue);
        checked(await client.from('ingest_jobs').upsert({id: candidate.id, title: candidate.title, url: candidate.url, status: skipped ? 'skipped' : 'failed', issue, updated_at: now()}, {onConflict: 'id'}));
        return {skipped: skipped ? 'invalid-pdf' : 'source-failed', source: candidate.id};
      }
    }
    try {return await processChunk(client, job);}
    catch (cause) {
      const quota = typeof cause === 'object' && cause !== null && 'quotaExhausted' in cause && cause.quotaExhausted === true;
      const issue = clean(cause instanceof Error ? cause.message : String(cause), 500);
      checked(await client.from('ingest_jobs').update({status: quota ? 'quota' : 'failed', issue, updated_at: now()}).eq('id', job.id));
      checked(await client.from('ingest_control').update({phase: quota ? 'awaiting_review' : 'running', last_error: issue, updated_at: now()}).eq('id', true));
      return {error: issue, quotaExhausted: quota};
    }
  } finally {await client.from('ingest_control').update({lease_until: null}).eq('id', true);}
}

async function adminAction(action: string, input: Data) {
  const client = db();
  if (action === 'status') {
    const control = checked(await client.from('ingest_control').select('*').eq('id', true).single()) as Data;
    const jobs = checked(await client.from('ingest_jobs').select('id,paper_id,title,url,status,next_chunk,question_count,provider,issue,created_at,updated_at').order('created_at', {ascending: false}).limit(50)) as Data[];
    const paperIds = jobs.map(job => job.paper_id).filter(Boolean);
    const papers = paperIds.length ? checked(await client.from('catalog_papers').select('id,status').in('id', paperIds)) as Data[] : [];
    const statuses = new Map(papers.map(paper => [paper.id, paper.status]));
    return {enabled: control.enabled, phase: control.phase, completedInCycle: control.completed_in_cycle, maxPapersPerCycle: control.max_papers_per_cycle, lastRunAt: control.last_run_at, lastError: control.last_error, jobs: jobs.map(job => ({id: job.id, paperId: job.paper_id, paperStatus: statuses.get(job.paper_id) ?? '', title: job.title, url: job.url, status: job.status, processedBlocks: job.next_chunk, questionCount: job.question_count, provider: job.provider, issue: job.issue, createdAt: job.created_at}))};
  }
  if (action === 'pause') {
    checked(await client.from('ingest_control').update({enabled: false, phase: 'paused', updated_at: now()}).eq('id', true));
    return {phase: 'paused'};
  }
  if (action === 'reject') {
    const id = clean(input.id, 100);
    const result = checked(await client.from('ingest_jobs').update({status: 'rejected', updated_at: now()}).eq('id', id).in('status', ['ready', 'failed', 'skipped']).select('id').maybeSingle()) as Data | null;
    if (!result) throw new Error('Lote não encontrado ou ainda em processamento.');
    return {id};
  }
  if (action === 'retry') {
    const id = clean(input.id, 100);
    const failed = checked(await client.from('ingest_jobs').select('id,paper_id').eq('id', id).eq('status', 'failed').maybeSingle()) as Data | null;
    if (!failed) throw new Error('Lote indisponível para nova tentativa.');
    const result = failed.paper_id
      ? checked(await client.from('ingest_jobs').update({status: 'extracting', issue: '', updated_at: now()}).eq('id', id).eq('status', 'failed').select('id').maybeSingle()) as Data | null
      : checked(await client.from('ingest_jobs').delete().eq('id', id).eq('status', 'failed').select('id').maybeSingle()) as Data | null;
    if (!result) throw new Error('Lote indisponível para nova tentativa.');
    return {id};
  }
  if (action === 'resume') {
    const ready = checked(await client.from('ingest_jobs').select('paper_id').eq('status', 'ready')) as Data[];
    if (ready.length) {
      const papers = checked(await client.from('catalog_papers').select('id,status').in('id', ready.map(job => job.paper_id))) as Data[];
      if (papers.length !== ready.length || papers.some(paper => paper.status !== 'published')) throw new Error('Publique ou descarte todos os lotes prontos antes de iniciar outra rodada.');
    }
    checked(await client.from('ingest_jobs').update({status: 'extracting', issue: ''}).eq('status', 'quota'));
    checked(await client.from('ingest_control').update({enabled: true, phase: 'running', completed_in_cycle: 0, last_error: '', updated_at: now()}).eq('id', true));
    return {phase: 'running'};
  }
  if (action === 'runOnce') return work();
  throw new Error('Ação desconhecida.');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  if (request.method !== 'POST') return new Response(JSON.stringify({error: {message: 'Método inválido.'}}), {status: 405, headers: {'Content-Type': 'application/json', ...cors}});
  try {
    if (new URL(request.url).searchParams.get('mode') === 'cron') {
      if (!env('DISCOVERY_CRON_KEY') || !equal(request.headers.get('x-discovery-cron-key') ?? '', env('DISCOVERY_CRON_KEY'))) return new Response(JSON.stringify({error: {message: 'Acesso negado.'}}), {status: 401, headers: {'Content-Type': 'application/json', ...cors}});
      return response(await work());
    }
    if (!await adminUid(request)) return new Response(JSON.stringify({error: {message: 'Acesso restrito ao administrador.'}}), {status: 403, headers: {'Content-Type': 'application/json', ...cors}});
    const input = (await request.json())?.data ?? {};
    return response(await adminAction(clean(input.action, 30), input));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Erro ao processar importação.';
    console.error('Autonomous ingest failed:', message);
    return new Response(JSON.stringify({error: {message}}), {status: 503, headers: {'Content-Type': 'application/json', ...cors}});
  }
});
