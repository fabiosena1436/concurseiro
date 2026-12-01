import {createClient} from 'npm:@supabase/supabase-js@2';
import {createRemoteJWKSet, jwtVerify} from 'npm:jose@6';
import {aiJson, aiJsonWithFallback, configuredProviders} from '../_shared/ai.mjs';
import {attemptQuestion, canonical, clean, emptyTaxonomy, filterKeys, paperPublicationIssues, questionPublicationIssues, requestedKeys, reviewWarnings, taxonomyKeys, validPaper, validQuestion, visibleAttempt} from '../_shared/catalogCore.mjs';

type Data = Record<string, any>;
const projectId = 'simulado-concurso-ia';
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'};
const env = (name: string) => Deno.env.get(name) || '';
const now = () => new Date().toISOString();
const fail = (status: number, message: string): never => {throw Object.assign(new Error(message), {status});};
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json', ...cors}});
const checked = <T>(result: {data: T | null; error: {message: string; code?: string} | null}): T => {if (result.error) throw result.error; return result.data as T;};
function checkedWrite<T>(result: {data: T | null; error: {message: string; code?: string} | null}, duplicateMessage?: string): T {
  const error = result.error;
  if (error?.code === '23505' && duplicateMessage) fail(409, duplicateMessage);
  if (error?.code && ['PT400', 'PT404', 'PT409'].includes(error.code)) fail(Number(error.code.slice(2)), error.message);
  return checked(result);
}
const catalog = () => {
  const secret = env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
  if (!env('SUPABASE_URL') || !secret) fail(503, 'Catálogo não configurado.');
  return createClient(env('SUPABASE_URL'), secret, {auth: {persistSession: false, autoRefreshToken: false}});
};
type Client = ReturnType<typeof catalog>;
type User = {uid: string; admin: boolean} | null;
async function userFrom(request: Request): Promise<User> {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  try {
    const {payload} = await jwtVerify(token, jwks, {issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, algorithms: ['RS256']});
    return typeof payload.sub === 'string' && payload.sub ? {uid: payload.sub, admin: payload.admin === true} : null;
  } catch {return null;}
}
const adminOnly = (user: User) => {if (!user?.admin) fail(403, 'Acesso restrito ao administrador.');};
const signedIn = (user: User) => {if (!user) fail(401, 'Entre na sua conta.');};
const sha256 = async (value: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const fingerprint = async (...values: unknown[]) => sha256(values.map(canonical).join('|'));
const standard = (value: string, entries: string[]) => entries.find(entry => canonical(entry) === canonical(value)) ?? value;
const inheritedMetadata = ({banca, year, concurso, tipo, orgao, cargo, escolaridade}: Data) => ({banca, year, concurso, tipo, orgao, cargo, escolaridade});
async function taxonomy(db: Client) {
  const row = checked((await db.from('catalog_taxonomy').select('data').eq('id', true).single()) as any) as Data;
  return {...emptyTaxonomy(), ...row.data};
}
async function row(db: Client, table: string, id: string) {
  const result = await db.from(table).select('*').eq('id', id).maybeSingle();
  return checked(result as any) as Data | null;
}
async function verifyPdf(db: Client, path: string) {
  const {data, error} = await db.storage.from('catalog-pdfs').download(path);
  if (error || !data || data.size < 5 || data.size > 20 * 1024 * 1024) fail(400, 'Envie um PDF de até 20 MB antes de salvar.');
  if (new TextDecoder().decode(await data!.slice(0, 5).arrayBuffer()) !== '%PDF-') fail(400, 'Arquivo inválido: o conteúdo não é PDF.');
}
async function removePdfs(db: Client, paths: string[]) {
  if (!paths.length) return;
  try {
    const {error} = await db.storage.from('catalog-pdfs').remove(paths);
    if (error) console.warn('Não foi possível limpar arquivos substituídos ou removidos do catálogo.');
  } catch {
    console.warn('Não foi possível limpar arquivos substituídos ou removidos do catálogo.');
  }
}
async function listed(db: Client, table: string, status: string, filters: Data, cursor: string, limit = 20) {
  const questions = table === 'catalog_questions';
  const fields = questions ? 'id,data,status,paper_id,version' : 'id,data,status';
  let query = db.from(table).select(fields).eq('status', status).order('id', {ascending: false}).limit(limit + 1);
  const keys = requestedKeys(filters);
  if (keys.length) query = query.contains('filter_keys', keys);
  if (cursor) query = query.lt('id', cursor);
  const rows = checked(await query) as Array<{id: string; data: Data; status: string; paper_id?: string; version?: number}>;
  const items = rows.slice(0, limit).map(item => ({
    ...item.data, id: item.id, status: item.status,
    ...(questions ? {paperId: item.paper_id, version: item.version} : {})
  }));
  return {items, nextCursor: rows.length > limit ? rows[limit - 1].id : null};
}
async function pdfResponse(request: Request, db: Client, user: User) {
  const url = new URL(request.url);
  const id = clean(url.searchParams.get('id'), 100);
  const kind = url.searchParams.get('kind') === 'answer' ? 'answerKeyPath' : 'pdfPath';
  const paper = await row(db, 'catalog_papers', id);
  if (!paper || (paper.status !== 'published' && !user?.admin)) fail(404, 'Prova não encontrada.');
  const path = paper!.data[kind];
  if (!path) fail(404, 'PDF não encontrado.');
  const {data, error} = await db.storage.from('catalog-pdfs').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) fail(503, 'PDF indisponível.');
  return new Response(null, {status: 302, headers: {...cors, Location: data!.signedUrl, 'Cache-Control': 'no-store'}});
}

async function handle(db: Client, action: string, input: Data, user: User): Promise<unknown> {
  if (action === 'getTaxonomy') return taxonomy(db);
  if (action === 'saveTaxonomy') {
    adminOnly(user);
    const next: Data = {};
    for (const key of taxonomyKeys) {
      const values = input.taxonomy?.[key];
      if (!Array.isArray(values) || values.length > 200) fail(400, 'Taxonomia inválida.');
      next[key] = values.map((value: unknown) => clean(value, 100)).filter(Boolean).filter((value: string, index: number, all: string[]) => all.findIndex(other => canonical(other) === canonical(value)) === index);
    }
    checked((await db.from('catalog_taxonomy').upsert({id: true, data: next, updated_at: now()})) as any);
    return next;
  }
  if (action === 'createPdfUpload') {
    adminOnly(user);
    const id = clean(input.paperId, 100);
    const kind = input.kind === 'answer' ? 'answer' : 'exam';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) fail(400, 'ID da prova inválido.');
    const path = `papers/${id}/${kind}-${crypto.randomUUID()}.pdf`;
    const {data, error} = await db.storage.from('catalog-pdfs').createSignedUploadUrl(path);
    if (error || !data?.token) fail(503, 'Não foi possível preparar o envio do PDF.');
    return {path, token: data!.token, uploadUrl: `${env('SUPABASE_URL')}/storage/v1/object/upload/sign/catalog-pdfs/${path}?token=${encodeURIComponent(data!.token)}`};
  }
  if (action === 'adminStats') {
    adminOnly(user);
    const count = async (table: string, status: string) => {
      const result = await db.from(table).select('id', {count: 'exact', head: true}).eq('status', status);
      if (result.error) throw result.error;
      return result.count ?? 0;
    };
    const [paperDrafts, papersPublished, questionDrafts, questionsPublished, questionsArchived] = await Promise.all([count('catalog_papers', 'draft'), count('catalog_papers', 'published'), count('catalog_questions', 'draft'), count('catalog_questions', 'published'), count('catalog_questions', 'archived')]);
    return {paperDrafts, papersPublished, questionDrafts, questionsPublished, questionsArchived};
  }
  if (action === 'questionFacets') {
    const result = await db.rpc('catalog_question_facets');
    return checked(result as any);
  }
  if (action === 'paperFacets') {
    return checked(await db.rpc('catalog_paper_facets'));
  }
  if (action === 'listPapers' || action === 'listQuestions' || action === 'countQuestions') {
    const table = action === 'listPapers' ? 'catalog_papers' : 'catalog_questions';
    const status = user?.admin && ['draft', 'archived'].includes(input.status) ? input.status : 'published';
    const filters = input.filters && typeof input.filters === 'object' && !Array.isArray(input.filters) ? input.filters : {};
    if (action === 'countQuestions') {
      let query = db.from('catalog_questions').select('id', {count: 'exact', head: true}).eq('status', 'published');
      const keys = requestedKeys(filters);
      if (keys.length) query = query.contains('filter_keys', keys);
      const result = await query;
      if (result.error) throw result.error;
      return {count: result.count ?? 0};
    }
    return listed(db, table, status, filters, clean(input.cursor, 100));
  }
  if (action === 'getPaper' || action === 'getQuestion') {
    const paper = action === 'getPaper';
    const item = await row(db, paper ? 'catalog_papers' : 'catalog_questions', clean(input.id, 100));
    if (!item || (item.status !== 'published' && !user?.admin)) fail(404, 'Conteúdo não encontrado.');
    return {
      ...item!.data, id: item!.id, status: item!.status,
      ...(paper ? {} : {paperId: item!.paper_id, version: item!.version})
    };
  }
  if (action === 'savePaper') {
    adminOnly(user);
    const id = clean(input.id, 100) || crypto.randomUUID();
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) fail(400, 'ID da prova inválido.');
    const t = await taxonomy(db);
    const raw = input.paper ?? {};
    const p = {
      ...raw, id,
      banca: standard(raw.banca, t.bancas),
      concurso: standard(raw.concurso, t.concursos),
      orgao: standard(raw.orgao, t.orgaos),
      tipo: standard(raw.tipo, t.tipos),
      cargo: standard(raw.cargo, t.cargos),
      escolaridade: standard(raw.escolaridade, t.escolaridades),
      materias: Array.isArray(raw.materias) ? raw.materias.map((value: string) => standard(value, t.materias)) : []
    };
    const status = p.status === 'published' ? 'published' : 'draft';
    const issues = status === 'published' ? paperPublicationIssues(p) : [];
    if (issues.length) fail(400, issues.join(' '));
    if (!validPaper(p)) fail(400, 'Dados ou arquivo da prova inválidos.');
    const old = await row(db, 'catalog_papers', id);
    if (clean(raw.updatedAt, 100) && raw.updatedAt !== old?.data.updatedAt) fail(409, 'A prova mudou. Reabra os dados e tente novamente.');
    await verifyPdf(db, p.pdfPath);
    if (p.answerKeyPath) await verifyPdf(db, p.answerKeyPath);
    const updatedAt = now();
    const preservedRights = old?.data.rightsConfirmed === true && old.data.pdfPath === p.pdfPath;
    const rightsConfirmed = p.rightsConfirmed === true;
    const next = {
      id, title: clean(p.title, 200), year: p.year,
      banca: clean(p.banca), concurso: clean(p.concurso), orgao: clean(p.orgao),
      tipo: clean(p.tipo), cargo: clean(p.cargo), escolaridade: clean(p.escolaridade),
      materias: [...new Set(p.materias.map((value: string) => clean(value)))],
      pdfPath: p.pdfPath, answerKeyPath: clean(p.answerKeyPath, 200),
      sourceUrl: clean(p.sourceUrl, 500), attribution: clean(p.attribution, 500), notes: clean(p.notes, 2000),
      rightsConfirmed,
      rightsConfirmedBy: rightsConfirmed ? (preservedRights && old?.data.rightsConfirmedBy || user!.uid) : null,
      rightsConfirmedAt: rightsConfirmed ? (preservedRights && old?.data.rightsConfirmedAt || updatedAt) : null,
      status, createdAt: old?.data.createdAt ?? updatedAt, updatedAt
    };
    const identity = await fingerprint(next.title, next.year, next.banca, next.concurso, next.orgao, next.tipo, next.cargo);
    checkedWrite(await db.rpc('save_catalog_paper_editorial', {
      p_id: id, p_before: old?.data ?? null, p_paper: next,
      p_identity_key: identity, p_filter_keys: filterKeys(next, 'paper')
    }), 'A prova mudou ou já existe outra prova com os mesmos dados de identificação.');
    const replaced = [old?.data.pdfPath !== next.pdfPath ? old?.data.pdfPath : null, old?.data.answerKeyPath !== next.answerKeyPath ? old?.data.answerKeyPath : null].filter((path): path is string => typeof path === 'string' && !!path);
    await removePdfs(db, replaced);
    return {id, updatedAt};
  }
  if (action === 'deletePaper') {
    adminOnly(user);
    const id = clean(input.id, 100);
    const paths = checkedWrite(await db.rpc('remove_catalog_paper', {p_id: id})) as Data;
    await removePdfs(db, [paths.pdfPath, paths.answerKeyPath].filter((path): path is string => typeof path === 'string' && !!path));
    return {id};
  }
  if (action === 'publishReviewedQuestions') {
    adminOnly(user);
    const paperId = clean(input.paperId, 100);
    const selection: Array<{id: string; version: number}> = Array.isArray(input.questions) ? input.questions : [];
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(paperId) || !selection.length || selection.length > 500 || selection.some(item =>
      !item || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(item.id) || !Number.isSafeInteger(item.version) || item.version < 1
    )) fail(400, 'Selecione entre 1 e 500 questões válidas desta prova.');
    const ids = selection.map(item => item.id);
    if (new Set(ids).size !== ids.length) fail(400, 'Remova as questões repetidas da seleção.');

    const paper = await row(db, 'catalog_papers', paperId);
    if (!paper) fail(404, 'Prova não encontrada.');
    if (paper!.status === 'draft') {
      const issues = paperPublicationIssues({...paper!.data, id: paperId});
      if (issues.length) fail(400, issues.join(' '));
      await verifyPdf(db, paper!.data.pdfPath);
      if (paper!.data.answerKeyPath) await verifyPdf(db, paper!.data.answerKeyPath);
    }

    const batches: string[][] = [];
    for (let start = 0; start < ids.length; start += 40) batches.push(ids.slice(start, start + 40));
    const pages = await Promise.all(batches.map(async batch => {
      const result = await db.from('catalog_questions').select('id,data,status,version').eq('paper_id', paperId).in('id', batch);
      return checked(result) as Array<{id: string; data: Data; status: string; version: number}>;
    }));
    const rows = pages.flat();
    const byId = new Map(rows.map(item => [item.id, item]));
    const questions = await Promise.all(selection.map(async item => {
      const selected = byId.get(item.id);
      if (!selected || selected.status !== 'draft' || selected.version !== item.version) fail(409, 'Uma questão selecionada mudou. Reabra a revisão e selecione as questões novamente.');
      const q = selected!.data;
      const warnings = reviewWarnings(q.warnings);
      const issues = questionPublicationIssues({...q, paperId, warnings});
      if (issues.length) fail(400, `Questão ${clean(q.number, 30) || item.id}: ${issues.join(' ')}`);
      const metadata = inheritedMetadata(paper!.data);
      return {
        id: item.id, version: item.version, warnings,
        identityKey: await fingerprint(paperId, q.number || q.text),
        metadata, filterKeys: filterKeys({...q, ...metadata, paperId}, 'question')
      };
    }));

    const published = checkedWrite(await db.rpc('publish_catalog_review', {
      p_paper_id: paperId, p_expected_paper: paper!.data, p_questions: questions, p_actor: user!.uid
    }), 'Há questões com o mesmo número ou enunciado nesta prova. Confira a seleção e as questões publicadas.');
    return {published};
  }
  if (action === 'saveQuestion') {
    adminOnly(user);
    const id = clean(input.id, 100) || crypto.randomUUID();
    const t = await taxonomy(db);
    const raw = input.question ?? {};
    const q = {...raw, subject: standard(raw.subject, t.materias), topic: standard(raw.topic, t.assuntos)};
    const publishing = q.status === 'published';
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || !validQuestion(q, false)) fail(400, 'Verifique o formato e a prova de origem da questão.');
    const issues = publishing ? questionPublicationIssues(q) : [];
    if (issues.length) fail(400, issues.join(' '));
    const paper = await row(db, 'catalog_papers', q.paperId);
    if (!paper || (publishing && paper.status !== 'published')) fail(400, 'Prova de origem inexistente ou não publicada.');
    const old = await row(db, 'catalog_questions', id);
    if (raw.version !== undefined && (!Number.isInteger(raw.version) || raw.version !== (old?.version ?? 0))) fail(409, 'A questão foi alterada. Reabra a revisão antes de salvar.');
    const version = (old?.version ?? 0) + 1;
    const updatedAt = now();
    const next = {
      id, paperId: q.paperId,
      sourceText: clean(q.sourceText, 20000), contextText: clean(q.contextText, 10000),
      number: clean(q.number, 30), page: Number.isInteger(q.page) ? q.page : null, adapted: q.adapted === true,
      text: clean(q.text, 20000), format: q.format,
      options: Array.isArray(q.options) ? q.options.slice(0, 5).map((value: unknown) => clean(value, 4000)) : [],
      correctAnswer: Number.isInteger(q.correctAnswer) ? q.correctAnswer : null,
      explanation: clean(q.explanation, 20000), observations: clean(q.observations, 2000),
      correctionReason: clean(q.correctionReason, 500), subject: clean(q.subject), topic: clean(q.topic),
      ...inheritedMetadata(paper!.data),
      status: q.status, warnings: Array.isArray(q.warnings) ? q.warnings.map((value: unknown) => clean(value)).filter(Boolean) : [],
      version, reviewedBy: publishing ? user!.uid : old?.data.reviewedBy ?? null,
      reviewedAt: publishing ? updatedAt : old?.data.reviewedAt ?? null,
      createdAt: old?.data.createdAt ?? updatedAt, updatedAt
    };
    const identity = await fingerprint(next.paperId, next.number || next.text);
    const savedVersion = checkedWrite(await db.rpc('save_catalog_question_editorial', {
      p_id: id, p_paper_id: next.paperId, p_expected_version: version - 1, p_expected_paper: paper!.data,
      p_question: next, p_identity_key: identity, p_filter_keys: filterKeys(next, 'question'),
      p_reason: next.correctionReason || 'Edição administrativa'
    }), 'A questão mudou ou já existe uma questão publicada com esse número ou enunciado.');
    return {id, version: savedVersion};
  }
  if (action === 'deleteQuestion') {
    adminOnly(user);
    const id = clean(input.id, 100);
    const old = await row(db, 'catalog_questions', id);
    if (!old) fail(404, 'Questão não encontrada.');
    if (input.version !== undefined && input.version !== old!.version) fail(409, 'A questão foi alterada. Reabra a revisão antes de arquivar.');
    if (old!.status === 'archived') return {id};
    const paper = await row(db, 'catalog_papers', old!.paper_id);
    if (!paper) fail(404, 'Prova de origem não encontrada.');
    const data = {...old!.data, ...inheritedMetadata(paper!.data), status: 'archived', version: old!.version + 1, updatedAt: now()};
    checkedWrite(await db.rpc('save_catalog_question_editorial', {p_id: id, p_paper_id: old!.paper_id, p_expected_version: old!.version, p_expected_paper: paper!.data, p_question: data, p_identity_key: old!.identity_key, p_filter_keys: filterKeys(data, 'question'), p_reason: 'Arquivamento'}));
    return {id};
  }
  if (action === 'aiProviderStatus') {
    adminOnly(user);
    return {configured: configuredProviders()};
  }
  if (action === 'suggestExplanations') {
    adminOnly(user);
    const paperId = clean(input.paperId, 100);
    const ids = Array.isArray(input.questionIds) ? input.questionIds.map((id: unknown) => clean(id, 100)) : [];
    if (!paperId || !ids.length || ids.length > 5 || ids.some((id: string) => !/^[A-Za-z0-9_-]{1,100}$/.test(id))) fail(400, 'Selecione até 5 questões válidas.');
    const paper = await row(db, 'catalog_papers', paperId);
    if (!paper) fail(404, 'Prova não encontrada.');
    const rows = checked((await db.from('catalog_questions').select('id,data,status').in('id', ids).eq('paper_id', paperId)) as any) as Data[];
    if (rows.length !== ids.length || rows.some(q => q.status !== 'draft' || !Number.isInteger(q.data.correctAnswer) || !q.data.options?.[q.data.correctAnswer])) fail(400, 'As questões precisam estar em rascunho e ter gabarito confirmado.');
    const concise = rows.map(q => ({id: q.id, number: q.data.number, subject: q.data.subject, sourceText: clean(q.data.sourceText, 3500), text: clean(q.data.text, 4000), options: q.data.options, correctAnswer: q.data.correctAnswer, contextText: clean(q.data.contextText, 3000)}));
    const prompt = `Você auxilia a revisão de provas. O gabarito informado já foi vinculado pelo administrador; não o altere. Redija justificativa objetiva em português para cada questão, explicando por que a alternativa indicada é correta e, quando possível, por que as demais não são. A justificativa deve ser compatível com o texto original e o contexto fornecidos. Se a questão mencionar frase, verbo destacado, imagem ou texto base, identifique exatamente esse trecho antes de justificar; nunca substitua por outro trecho parecido. Não invente lei, artigo, data, fonte, citação ou cálculo. Se faltar contexto, houver ambiguidade, a alternativa parecer incorreta ou você não puder justificar com segurança, devolva explanation vazia e warning curto. JSON estrito: {"suggestions":[{"id":"...","explanation":"...","warning":"..."}]}. Questões: ${JSON.stringify(concise)}`;
    const {data, provider} = await aiJsonWithFallback(prompt, aiJson, value => Array.isArray(value?.suggestions));
    const suggestions = ids.map((id: string) => {
      const item = data.suggestions.find((value: Data) => value?.id === id);
      const explanation = clean(item?.explanation, 8000);
      return {id, explanation, warning: clean(item?.warning, 500) || (explanation ? '' : 'A IA não conseguiu justificar esta resposta com segurança.')};
    });
    return {suggestions, provider};
  }
  if (action === 'importDrafts') {
    adminOnly(user);
    const paperId = clean(input.paperId, 100);
    const raw = clean(input.raw, 18000);
    if (typeof input.raw !== 'string' || input.raw.length > 18000 || raw.length < 20 || !(await row(db, 'catalog_papers', paperId))) fail(400, 'Selecione uma prova e cole até 18 mil caracteres.');
    const jobId = await sha256(`${paperId}|${raw}`);
    const job = await row(db, 'catalog_import_jobs', jobId);
    if (job) {
      const rows = checked((await db.from('catalog_questions').select('id,data').in('id', job.question_ids)) as any) as Data[];
      return {drafts: rows.map(q => ({...q.data, id: q.id}))};
    }
    const prompt = `Organize o texto copiado de uma prova em rascunhos. Preserve o sentido original. Não invente trechos, alternativas, explicações nem gabaritos. Cada item deve ter sourceText (trecho exato de origem), text (enunciado limpo), options (strings), format (multiple ou true_false), subject, topic, warnings (lista de problemas; sinalize imagem, tabela, fórmula ou texto incompleto). Também extraia paper (title, banca, concurso, orgao, tipo, cargo, escolaridade, materias, year) somente de informações explícitas no texto; omita campos desconhecidos. Responda JSON {"paper":{},"questions":[...]}, máximo 30 questões. Texto:\n${raw}`;
    const {data: parsed, provider} = await aiJsonWithFallback(prompt);
    if (!Array.isArray(parsed?.questions) || !parsed.questions.length) fail(502, 'A IA não identificou questões completas.');
    const paper = (await row(db, 'catalog_papers', paperId))!.data;
    const sharedContext = /Texto base para as questões[^:]*:\n([\s\S]*?)(?=\n\s*Quest(?:ã|a)o\s*\d+)/i.exec(raw)?.[1]?.trim() ?? '';
    const drafts = parsed.questions.slice(0, 30).map((q: Data, index: number) => ({id: `${jobId.slice(0, 30)}-${index}`, paperId, sourceText: clean(q.sourceText, 20000) || raw, contextText: clean(sharedContext, 10000), text: clean(q.text, 20000), options: Array.isArray(q.options) ? q.options.slice(0, 5).map((value: unknown) => clean(value, 4000)) : [], format: q.format === 'true_false' ? 'true_false' : 'multiple', subject: clean(q.subject), topic: clean(q.topic), warnings: Array.isArray(q.warnings) ? q.warnings.map((value: unknown) => clean(value)).filter(Boolean) : ['Confira a transcrição com o original.'], correctAnswer: null, explanation: '', adapted: false, status: 'draft', version: 1, banca: paper.banca, year: paper.year, concurso: paper.concurso, tipo: paper.tipo, orgao: paper.orgao, cargo: paper.cargo, escolaridade: paper.escolaridade, createdAt: now(), updatedAt: now()}));
    for (const draft of drafts) checked((await db.from('catalog_questions').upsert({id: draft.id, paper_id: paperId, data: draft, status: 'draft', identity_key: await fingerprint(paperId, draft.text), filter_keys: filterKeys(draft, 'question'), version: 1}, {onConflict: 'id', ignoreDuplicates: true})) as any);
    checked((await db.from('catalog_import_jobs').upsert({id: jobId, paper_id: paperId, question_ids: drafts.map((q: Data) => q.id)}, {onConflict: 'id', ignoreDuplicates: true})) as any);
    const saved = checked((await db.from('catalog_questions').select('id,data').in('id', drafts.map((q: Data) => q.id))) as any) as Data[];
    return {drafts: saved.map(q => ({...q.data, id: q.id})), paper: parsed.paper ?? null, provider};
  }
  if (action === 'studyHint') {
    signedIn(user);
    const question = await row(db, 'catalog_questions', clean(input.questionId, 100));
    if (!question || question.status !== 'published') fail(404, 'Questão não encontrada.');
    const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
    const reserved = checked((await db.rpc('reserve_catalog_hint', {p_user_id: user!.uid, p_day: day})) as any);
    if (!reserved) fail(429, 'Limite diário de 20 dicas atingido.');
    try {
      const q = question!.data;
      const prompt = `Você é um tutor de concursos. Ajude o estudante a raciocinar sobre a questão sem fornecer letra, gabarito ou resposta final. Dê uma pista curta e uma pergunta orientadora. Se depender de lei ou fato atual, peça conferência na fonte atualizada. Responda JSON {"hint":"..."}. Questão: ${clean(q.text, 5000)}. Alternativas: ${JSON.stringify(q.options)}. Matéria: ${clean(q.subject)}; assunto: ${clean(q.topic)}. Pedido: ${clean(input.message, 500) || 'Dê uma primeira dica.'}`;
      const {data: result} = await aiJsonWithFallback(prompt);
      return {hint: clean(result?.hint, 1800)};
    } catch (error) {await db.rpc('release_catalog_hint', {p_user_id: user!.uid, p_day: day}); throw error;}
  }
  if (action === 'startAttempt' || action === 'startFilteredAttempt') {
    signedIn(user);
    let questions: Data[] = [];
    if (action === 'startAttempt') {
      const ids = Array.isArray(input.questionIds) ? [...new Set(input.questionIds)].filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id)) : [];
      if (!ids.length || ids.length > 50) fail(400, 'Escolha de 1 a 50 questões.');
      const rows = checked((await db.from('catalog_questions').select('id,data,status').in('id', ids)) as any) as Data[];
      if (rows.length !== ids.length || rows.some(q => q.status !== 'published')) fail(400, 'Uma das questões não está disponível.');
      questions = ids.map(id => rows.find(q => q.id === id)!.data);
    } else {
      if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) fail(400, 'Escolha de 1 a 50 questões.');
      const page = await listed(db, 'catalog_questions', 'published', input.filters ?? {}, '', input.quantity);
      questions = page.items;
      if (!questions.length) fail(400, 'Nenhuma questão disponível para esses filtros.');
    }
    const id = crypto.randomUUID();
    const attempt = {id, userId: user!.uid, questionIds: questions.map(q => q.id), snapshot: questions.map(attemptQuestion), answers: {}, status: 'in_progress', createdAt: now()};
    checked((await db.from('catalog_attempts').insert({id, user_id: user!.uid, data: attempt})) as any);
    return {id};
  }
  if (action === 'getAttempt' || action === 'listAttempts') {
    signedIn(user);
    if (action === 'getAttempt') {
      const attempt = await row(db, 'catalog_attempts', clean(input.id, 100));
      if (!attempt || (attempt.user_id !== user!.uid && !user?.admin)) fail(404, 'Treino não encontrado.');
      return visibleAttempt({...attempt!.data, status: attempt!.status});
    }
    let query = db.from('catalog_attempts').select('id,data,status,created_at').eq('user_id', user!.uid).order('created_at', {ascending: false}).order('id', {ascending: false}).limit(21);
    const cursor = clean(input.cursor, 100);
    if (cursor) {
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cursor)) fail(400, 'Página de treinos inválida.');
      const anchor = checked((await db.from('catalog_attempts').select('created_at').eq('id', cursor).eq('user_id', user!.uid).maybeSingle()) as any) as Data | null;
      if (!anchor) fail(404, 'Página de treinos não encontrada.');
      query = query.or(`created_at.lt.${anchor!.created_at},and(created_at.eq.${anchor!.created_at},id.lt.${cursor})`);
    }
    const rows = checked((await query) as any) as Data[];
    return {items: rows.slice(0, 20).map(q => {const a = q.data; return {id: q.id, userId: a.userId, questionIds: a.questionIds, status: q.status, score: a.score ?? null, timeTaken: a.timeTaken ?? null, createdAt: a.createdAt ?? q.created_at, completedAt: a.completedAt ?? null};}), nextCursor: rows.length > 20 ? rows[19].id : null};
  }
  if (action === 'saveAttempt' || action === 'finishAttempt') {
    signedIn(user);
    const args = {p_user_id: user!.uid, p_id: clean(input.id, 100), p_answers: input.answers ?? {}, p_finish: action === 'finishAttempt'};
    const result = input.expected === undefined ? await db.rpc('save_catalog_attempt', args)
      : await db.rpc('save_catalog_attempt_changes', {...args, p_expected: input.expected});
    return checkedWrite(result);
  }
  fail(400, 'Ação desconhecida.');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  try {
    const db = catalog();
    const user = await userFrom(request);
    if (request.method === 'GET') return await pdfResponse(request, db, user);
    if (request.method !== 'POST') fail(405, 'Método inválido.');
    const body = await request.json();
    if (!body?.data || typeof body.data !== 'object' || Array.isArray(body.data)) fail(400, 'Dados inválidos.');
    return reply({data: await handle(db, clean(body.data.action, 40), body.data, user)});
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error && Number.isInteger(error.status) ? Number(error.status) : 503;
    const message = error instanceof Error && (status !== 503 || ('publicMessage' in error && error.publicMessage === true)) ? error.message : 'Não foi possível concluir a operação. Tente novamente.';
    console.error('Catalog request failed:', error instanceof Error ? error.message : error);
    return reply({error: {message}}, status);
  }
});
