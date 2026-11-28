import {createClient} from 'npm:@supabase/supabase-js@2';
import {createRemoteJWKSet, jwtVerify} from 'npm:jose@6';
import {answerDetails, isLegalSubject, normalizeQuestion, readSession} from '../_shared/studyCore.mjs';

const projectId = 'simulado-concurso-ia';
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS'};
const env = (name: string) => Deno.env.get(name) || '';
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const canonical = (value: string) => value.toLocaleLowerCase('pt-BR').trim();
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json', ...cors}});
class ApiError extends Error {constructor(message: string, readonly status: number) {super(message);}}
const fail = (message: string, status = 400): never => {throw new ApiError(message, status);};

function db() {
  const secret = env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
  if (!env('SUPABASE_URL') || !secret) fail('Banco de estudo não configurado.', 503);
  return createClient(env('SUPABASE_URL'), secret, {auth: {persistSession: false, autoRefreshToken: false}});
}

async function userFromRequest(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) fail('Entre na sua conta.', 401);
  try {
    const {payload} = await jwtVerify(token, jwks, {issuer: `https://securetoken.google.com/${projectId}`, audience: projectId, algorithms: ['RS256']});
    if (typeof payload.sub !== 'string' || !payload.sub) fail('Sessão de autenticação inválida.', 401);
    return {uid: payload.sub, token};
  } catch {fail('Sessão de autenticação inválida.', 401);}
}

async function legacyUnlocked(uid: string, token: string) {
  try {
    const response = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}`, {headers: {Authorization: `Bearer ${token}`}, signal: AbortSignal.timeout(5000)});
    if (!response.ok) return false;
    const body = await response.json();
    return body?.fields?.isUnlocked?.booleanValue === true;
  } catch {return false;}
}

type Config = {mode: 'learning' | 'exam'; difficulty: 'basic' | 'intermediate' | 'advanced'; quantity: number; subject: string; topic: string; concurso: string; cargo: string; banca: string; edital: string; useHistory: boolean};
type Question = {id: string; question: string; options: string[]; correctAnswer: number; explanation: string; theory: string; optionComments: string[]; memoryTip: string; subject: string; topic: string; difficulty: Config['difficulty']; source: 'generated_ai'};

function providerConfig() {
  const requested = env('STUDY_AI_PROVIDER') || 'gemini';
  const provider = ['gemini', 'groq', 'openrouter'].includes(requested) ? requested : 'gemini';
  const key = provider === 'groq' ? env('GROQ_API_KEY') : provider === 'openrouter' ? env('OPENROUTER_API_KEY') : env('GEMINI_API_KEY');
  if (!key || key === 'disabled') fail('O provedor de IA não está disponível.', 503);
  return {provider, key};
}

async function aiJson(provider: string, key: string, prompt: string) {
  let response: Response;
  if (provider === 'gemini') {
    const model = env('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({contents: [{role: 'user', parts: [{text: prompt}]}], generationConfig: {responseMimeType: 'application/json'}}), signal: AbortSignal.timeout(30000)});
  } else {
    const url = provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
    response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...(provider === 'openrouter' ? {'HTTP-Referer': 'https://concurseiro-beryl.vercel.app', 'X-Title': 'Concurseiro Inteligente'} : {})}, body: JSON.stringify({model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'openrouter/free', messages: [{role: 'system', content: 'Crie questões autorais de concursos. Responda somente JSON válido.'}, {role: 'user', content: prompt}], max_completion_tokens: 4096, ...(provider === 'groq' ? {response_format: {type: 'json_object'}} : {})}), signal: AbortSignal.timeout(30000)});
  }
  if (!response.ok) fail(response.status === 429 ? 'A cota gratuita da IA foi atingida.' : 'A IA está indisponível no momento.', response.status === 429 ? 429 : 503);
  const body = await response.json();
  const raw = provider === 'gemini' ? body?.candidates?.[0]?.content?.parts?.map((part: {text?: string}) => part.text || '').join('') : body?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || !raw.trim()) fail('A IA retornou uma resposta vazia.', 502);
  try {return JSON.parse(raw);} catch {fail('A IA retornou questões em formato inválido.', 502);}
}

async function generateQuestions(config: Config, recent: string[]): Promise<Question[]> {
  const {provider, key} = providerConfig();
  const optionCount = config.banca === 'Cespe/Cebraspe' ? 2 : 5;
  const sizes = Array.from({length: Math.ceil(config.quantity / 5)}, (_, index) => Math.min(5, config.quantity - index * 5));
  const generateBatch = async (size: number, batchIndex: number): Promise<Question[]> => {
    const prompt = `Crie ${size} questões AUTORAIS, originais e diferentes das demais, em português do Brasil. Lote ${batchIndex + 1} de ${sizes.length}. Não atribua as questões a banca ou prova oficial. Concurso: ${config.concurso}; cargo: ${config.cargo}; estilo da banca: ${config.banca}; disciplina: ${config.subject}; assunto: ${config.topic || 'variado'}; dificuldade: ${config.difficulty}. Edital fornecido: ${config.edital || 'não fornecido'}. Evite repetir estes enunciados: ${JSON.stringify(recent)}. Cada questão deve ter exatamente ${optionCount} alternativas, uma única resposta correta, explicação didática acessível, fundamentação teórica, um comentário para CADA alternativa e uma dica de memorização. Evite conteúdo jurídico, citações legais, alternativas ambíguas e repetição. Responda só JSON: {"questions":[{"question":"...","options":["..."],"correctAnswer":0,"explanation":"...","theory":"...","optionComments":["..."],"memoryTip":"...","topic":"..."}]}.`;
    const payload = await aiJson(provider, key, prompt);
    const items: unknown = payload?.questions;
    if (!Array.isArray(items) || items.length !== size) fail('A IA retornou uma quantidade incorreta de questões.', 502);
    return items.map((value: unknown, index): Question => {
      const q = value as Record<string, unknown>;
      if (!q || typeof q.question !== 'string' || !q.question.trim() || q.question.length > 5000 || !Array.isArray(q.options) || q.options.length !== optionCount || q.options.some(item => typeof item !== 'string' || !item.trim() || item.length > 1000) || !Number.isInteger(q.correctAnswer) || (q.correctAnswer as number) < 0 || (q.correctAnswer as number) >= optionCount || typeof q.explanation !== 'string' || !q.explanation.trim() || typeof q.theory !== 'string' || !q.theory.trim() || !Array.isArray(q.optionComments) || q.optionComments.length !== optionCount || q.optionComments.some(item => typeof item !== 'string' || !item.trim()) || typeof q.memoryTip !== 'string' || !q.memoryTip.trim()) fail('A IA retornou uma questão incompleta.', 502);
      return {id: `q${batchIndex * 5 + index + 1}`, question: clean(q.question, 5000), options: (q.options as string[]).map(option => clean(option, 1000)), correctAnswer: q.correctAnswer as number, explanation: clean(q.explanation, 3000), theory: clean(q.theory, 3000), optionComments: (q.optionComments as string[]).map(comment => clean(comment, 1000)), memoryTip: clean(q.memoryTip, 1000), subject: config.subject, topic: clean(q.topic, 100) || config.topic || 'Geral', difficulty: config.difficulty, source: 'generated_ai'};
    });
  };
  const batches: Question[][] = [];
  for (let i = 0; i < sizes.length; i += 2) batches.push(...await Promise.all(sizes.slice(i, i + 2).map((size, offset) => generateBatch(size, i + offset))));
  const questions = batches.flat();
  const seen = new Set(recent.map(normalizeQuestion));
  for (const q of questions) {
    const normalized = normalizeQuestion(q.question);
    if (seen.has(normalized)) fail('A IA repetiu uma questão recente. Tente novamente.', 502);
    if (isLegalSubject(`${q.question} ${q.explanation} ${q.theory}`)) fail('A IA incluiu conteúdo jurídico sem validação. Tente outra disciplina.', 502);
    seen.add(normalized);
  }
  return questions;
}

async function handleStart(client: ReturnType<typeof db>, input: Record<string, unknown>, uid: string, token: string) {
  const mode = input.mode;
  const difficulty = input.difficulty;
  const quantity = input.quantity;
  if (!['learning', 'exam'].includes(mode as string) || !['basic', 'intermediate', 'advanced'].includes(difficulty as string) || !Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 40) fail('Configuração de estudo inválida.');
  const config: Config = {mode: mode as Config['mode'], difficulty: difficulty as Config['difficulty'], quantity: quantity as number, subject: clean(input.subject, 100), topic: clean(input.topic, 100), concurso: clean(input.concurso, 100), cargo: clean(input.cargo, 100), banca: clean(input.banca, 100) || 'Outra', edital: clean(input.edital, 4000), useHistory: input.useHistory !== false};
  if (!config.concurso || !config.subject) fail('Informe concurso e disciplina.');
  if (isLegalSubject(`${config.subject} ${config.topic} ${config.edital}`)) fail('Questões jurídicas aguardam validação de fontes legais. Escolha outra disciplina por enquanto.');
  let recent: string[] = [];
  if (config.useHistory) {
    const {data: previous, error} = await client.from('study_sessions').select('config,questions').eq('user_id', uid).order('created_at', {ascending: false}).limit(8);
    if (error) throw error;
    recent = (previous ?? []).filter(row => canonical(row.config.concurso) === canonical(config.concurso) && canonical(row.config.subject) === canonical(config.subject)).flatMap(row => row.questions.map((q: Question) => q.question)).slice(0, 30).map(value => clean(value, 200));
    if (!config.topic) {
      const {data: profiles, error: profileError} = await client.from('study_profiles').select('topic,mastery_level,recent_accuracy').eq('user_id', uid).eq('concurso_key', canonical(config.concurso)).eq('subject_key', canonical(config.subject)).order('recent_accuracy', {ascending: true}).limit(1);
      if (profileError) throw profileError;
      if (profiles?.[0]?.topic && profiles[0].mastery_level !== 'consolidated') config.topic = clean(profiles[0].topic, 100);
    }
  }
  const unlocked = await legacyUnlocked(uid, token);
  let reserved = false;
  if (!unlocked) {
    const {data: allowed, error} = await client.rpc('reserve_study_generation', {p_user_id: uid});
    if (error) throw error;
    if (!allowed) fail('Limite gratuito de três sessões inteligentes atingido.', 403);
    reserved = true;
  }
  try {
    const questions = await generateQuestions(config, recent);
    const createdAt = new Date().toISOString();
    const deadlineAt = config.mode === 'exam' ? new Date(Date.now() + config.quantity * 6 * 60_000).toISOString() : null;
    const {data, error} = await client.from('study_sessions').insert({user_id: uid, mode: config.mode, config: {...config, edital: config.edital ? 'Fornecido pelo candidato' : ''}, questions, created_at: createdAt, deadline_at: deadlineAt}).select('id').single();
    if (error) throw error;
    return {id: data.id};
  } catch (error) {
    if (reserved) {
      try {
        const refund = await client.rpc('release_study_generation', {p_user_id: uid});
        if (refund.error) console.error('Study quota refund failed:', refund.error.message);
      } catch (refundError) {console.error('Study quota refund failed:', refundError);}
    }
    throw error;
  }
}

async function handle(client: ReturnType<typeof db>, input: Record<string, unknown>, uid: string, token: string) {
  const action = clean(input.action, 30);
  if (action === 'start') return await handleStart(client, input, uid, token);
  if (action === 'overview') {
    const [profiles, sessions, stats] = await Promise.all([
      client.from('study_profiles').select('*').eq('user_id', uid).limit(200),
      client.from('study_sessions').select('id,mode,status,score,completed_at,config').eq('user_id', uid).order('created_at', {ascending: false}).limit(50),
      client.from('study_stats').select('*').eq('user_id', uid).maybeSingle(),
    ]);
    if (profiles.error || sessions.error || stats.error) throw profiles.error || sessions.error || stats.error;
    return {
      profiles: (profiles.data ?? []).map(row => ({id: row.profile_key, concurso: row.concurso, subject: row.subject, topic: row.topic, totalAttempts: row.total_attempts, correctAnswers: row.correct_answers, incorrectAnswers: row.incorrect_answers, accuracy: Number(row.accuracy), recentAccuracy: Number(row.recent_accuracy), masteryLevel: row.mastery_level, recurringErrors: row.recurring_errors, lastStudiedAt: row.last_studied_at, nextReviewAt: row.next_review_at})),
      stats: stats.data ? {totalAnswered: stats.data.total_answered, totalCorrect: stats.data.total_correct, sessionsCompleted: stats.data.sessions_completed, totalTimeSeconds: stats.data.total_time_seconds} : {totalAnswered: 0, totalCorrect: 0, sessionsCompleted: 0, totalTimeSeconds: 0},
      attempts: (sessions.data ?? []).map(row => ({id: row.id, mode: row.mode, status: row.status, score: row.score === null ? undefined : Number(row.score), completedAt: row.completed_at, concurso: row.config.concurso, subject: row.config.subject})),
    };
  }
  const id = clean(input.id, 100);
  if (!/^[a-f0-9-]{36}$/i.test(id)) fail('Sessão inválida.');
  if (action === 'get') {
    const {data, error} = await client.from('study_sessions').select('*').eq('id', id).eq('user_id', uid).maybeSingle();
    if (error) throw error;
    if (!data) fail('Sessão não encontrada.', 404);
    return readSession(data);
  }
  if (action === 'answer') {
    const questionId = clean(input.questionId, 100);
    if (!/^q[1-9][0-9]?$/.test(questionId) || !Number.isInteger(input.selectedAnswer)) fail('Resposta inválida.');
    const {data, error} = await client.rpc('record_study_answer', {p_user_id: uid, p_session_id: id, p_question_id: questionId, p_selected: input.selectedAnswer});
    if (error) throw error;
    return data.mode === 'learning' ? answerDetails(data.question, data.answer) : {saved: true};
  }
  if (action === 'mark') {
    const questionId = clean(input.questionId, 100);
    if (!/^q[1-9][0-9]?$/.test(questionId)) fail('Questão inválida.');
    const {data, error} = await client.rpc('toggle_study_mark', {p_user_id: uid, p_session_id: id, p_question_id: questionId});
    if (error) throw error;
    return {marked: data};
  }
  if (action === 'finish') {
    const settings = await client.from('study_settings').select('minimum_answers,thresholds').eq('id', true).maybeSingle();
    if (settings.error) throw settings.error;
    const {data, error} = await client.rpc('finish_study_session', {p_user_id: uid, p_session_id: id, p_minimum: settings.data?.minimum_answers ?? 5, p_thresholds: settings.data?.thresholds ?? [50, 70, 85, 95]});
    if (error) throw error;
    return readSession(data);
  }
  fail('Ação desconhecida.');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  if (request.method !== 'POST') return reply({error: {message: 'Método inválido.'}}, 405);
  try {
    const {uid, token} = await userFromRequest(request);
    const body = await request.json();
    const input = body?.data;
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Dados inválidos.');
    return reply({data: await handle(db(), input, uid, token)});
  } catch (error) {
    const known = ['Sessão não encontrada.', 'Sessão já concluída.', 'O tempo da prova terminou. Finalize a sessão.', 'Resposta inválida.', 'Questão inválida.', 'Prova não encontrada.', 'Prova já concluída.'];
    const status = error instanceof ApiError ? error.status : known.includes(error instanceof Error ? error.message : '') ? 409 : 503;
    const message = error instanceof ApiError || (error instanceof Error && known.includes(error.message)) ? error.message : 'Não foi possível concluir a operação. Tente novamente.';
    console.error('Study request failed:', error instanceof Error ? error.message : error);
    return reply({error: {message}}, status);
  }
});
