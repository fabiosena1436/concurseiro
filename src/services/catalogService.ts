import {auth} from './firebase';
import type {BankAttempt, BankAttemptSummary, BankQuestion, CatalogFilters, DiscoverySettings, Paper, PaperFacets, QuestionFacets, SourceCandidate, Taxonomy, TelegramInboxItem} from '../types/catalog';

const endpoint = import.meta.env.VITE_CATALOG_ENDPOINT || 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/catalog';
const discoveryEndpoint = import.meta.env.VITE_DISCOVERY_ENDPOINT || 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/discovery';
const ingestEndpoint = import.meta.env.VITE_INGEST_ENDPOINT || 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/ingest';

async function discoveryCall<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre na conta de administrador.');
  const response = await fetch(discoveryEndpoint, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify({data: {action, ...input}})});
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload && typeof payload === 'object' && 'error' in payload ? payload.error : null;
    const message = error && typeof error === 'object' && 'message' in error ? error.message : null;
    throw new Error(typeof message === 'string' ? message : 'Não foi possível carregar as fontes. Tente novamente.');
  }
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Resposta inválida do servidor.');
  return payload.data as T;
}

async function ingestCall<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre na conta de administrador.');
  const response = await fetch(ingestEndpoint, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify({data: {action, ...input}})});
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload && payload.error && typeof payload.error === 'object' && 'message' in payload.error ? payload.error.message : null;
    throw new Error(typeof message === 'string' ? message : 'Não foi possível consultar a importação automática.');
  }
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Resposta inválida do servidor.');
  return payload.data as T;
}

export async function catalogCall<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(endpoint, {method: 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})}, body: JSON.stringify({data: {action, ...input}})});
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload && typeof payload === 'object' && 'error' in payload ? payload.error : null;
    const message = error && typeof error === 'object' && 'message' in error ? error.message : null;
    throw new Error(typeof message === 'string' ? message : 'Não foi possível carregar o acervo. Tente novamente.');
  }
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Resposta inválida do servidor.');
  return payload.data as T;
}

export type Page<T> = {items: T[]; nextCursor: string | null};
export const listPapers = (filters: CatalogFilters = {}, cursor?: string, status?: 'draft') => catalogCall<Page<Paper>>('listPapers', {filters, cursor, status});
export const listQuestions = (filters: CatalogFilters = {}, cursor?: string, status?: 'draft' | 'archived') => catalogCall<Page<BankQuestion>>('listQuestions', {filters, cursor, status});
export const getPaper = (id: string) => catalogCall<Paper>('getPaper', {id});
export const getQuestion = (id: string) => catalogCall<BankQuestion>('getQuestion', {id});
export const studyHint = (questionId: string, message: string) => catalogCall<{hint: string}>('studyHint', {questionId, message});
export const savePaper = (paper: Paper) => catalogCall<{id: string; updatedAt?: string}>('savePaper', {id: paper.id, paper});
export const deletePaper = (id: string) => catalogCall<{id: string}>('deletePaper', {id});
export const saveQuestion = (question: BankQuestion) => catalogCall<{id: string; version: number}>('saveQuestion', {id: question.id, question});
export const publishReviewedQuestions = (paperId: string, questions: Array<Pick<BankQuestion, 'id' | 'version'>>) =>
  catalogCall<{published: number}>('publishReviewedQuestions', {paperId, questions});
export const deleteQuestion = (id: string, version?: number) => catalogCall<{id: string}>('deleteQuestion', {id, version});
export type PaperSuggestion = Partial<Pick<Paper, 'title' | 'year' | 'banca' | 'concurso' | 'orgao' | 'tipo' | 'cargo' | 'escolaridade' | 'materias'>>;
export const importDrafts = (paperId: string, raw: string) => catalogCall<{drafts: BankQuestion[]; paper?: PaperSuggestion | null; provider?: string}>('importDrafts', {paperId, raw});
export const suggestExplanations = (paperId: string, questionIds: string[]) => catalogCall<{suggestions: Array<{id: string; explanation: string; warning: string}>; provider: string}>('suggestExplanations', {paperId, questionIds});
export const getAiProviderStatus = () => catalogCall<{configured: string[]}>('aiProviderStatus');
export const startAttempt = (questionIds: string[]) => catalogCall<{id: string}>('startAttempt', {questionIds});
export const startFilteredAttempt = (filters: CatalogFilters, quantity: number) => catalogCall<{id: string}>('startFilteredAttempt', {filters, quantity});
export const countQuestions = (filters: CatalogFilters) => catalogCall<{count: number}>('countQuestions', {filters});
export const getQuestionFacets = () => catalogCall<QuestionFacets>('questionFacets');
export const getPaperFacets = () => catalogCall<PaperFacets>('paperFacets');
export const adminStats = () => catalogCall<{paperDrafts: number; papersPublished: number; questionDrafts: number; questionsPublished: number; questionsArchived: number}>('adminStats');
export const getTaxonomy = () => catalogCall<Taxonomy>('getTaxonomy');
export const importSourceCandidates = (items: Array<Pick<SourceCandidate, 'title' | 'year' | 'banca' | 'orgao' | 'cargo' | 'url'>>) => discoveryCall<{added: number; existing: number}>('importSourceCandidates', {items});
export const listSourceCandidates = (cursor?: string) => discoveryCall<Page<SourceCandidate>>('listSourceCandidates', {cursor});
export const reviewSourceCandidate = (id: string, status: SourceCandidate['status'], paperId?: string) => discoveryCall<{id: string}>('reviewSourceCandidate', {id, status, paperId});
export const getDiscoverySettings = () => discoveryCall<DiscoverySettings>('getDiscoverySettings');
export const saveDiscoverySettings = (enabled: boolean, terms: string[]) => discoveryCall<DiscoverySettings>('saveDiscoverySettings', {enabled, terms});
export const runDiscoverySearch = (term: string) => discoveryCall<{added: number; found: number}>('runDiscoverySearch', {term});
export const listTelegramInbox = (cursor?: string) => discoveryCall<Page<TelegramInboxItem>>('listTelegramInbox', {cursor});
export const searchTelegramInbox = (query: string) => discoveryCall<Page<TelegramInboxItem>>('searchTelegramInbox', {query});
export type TelegramWebhookStatus = {connected: boolean; pending: number; lastError: string; botUsername: string};
async function telegramAdminCall<T>(functionName: 'configureTelegramWebhook' | 'telegramWebhookStatus'): Promise<T> {
  return discoveryCall<T>(functionName);
}
export const configureTelegramWebhook = () => telegramAdminCall<{connected: boolean}>('configureTelegramWebhook');
export const getTelegramWebhookStatus = () => telegramAdminCall<TelegramWebhookStatus>('telegramWebhookStatus');
export type IngestJob = {id: string; paperId: string | null; paperStatus: string; title: string; url: string; status: 'extracting' | 'ready' | 'reviewed' | 'quota' | 'skipped' | 'failed' | 'rejected'; processedBlocks: number; questionCount: number; provider: string; issue: string; createdAt: string};
export type IngestStatus = {enabled: boolean; phase: 'running' | 'awaiting_review' | 'paused'; completedInCycle: number; maxPapersPerCycle: number; lastRunAt: string | null; lastError: string; jobs: IngestJob[]};
export const getIngestStatus = () => ingestCall<IngestStatus>('status');
export const pauseIngest = () => ingestCall<{phase: string}>('pause');
export const resumeIngest = () => ingestCall<{phase: string}>('resume');
export const runIngestOnce = () => ingestCall<{skipped?: string; error?: string; chunk?: number; totalChunks?: number; ready?: boolean}>('runOnce');
export const rejectIngestJob = (id: string) => ingestCall<{id: string}>('reject', {id});
export const retryIngestJob = (id: string) => ingestCall<{id: string}>('retry', {id});
export const saveTaxonomy = (taxonomy: Taxonomy) => catalogCall<Taxonomy>('saveTaxonomy', {taxonomy});
export const getAttempt = (id: string) => catalogCall<BankAttempt>('getAttempt', {id});
export const saveAttempt = (id: string, answers: Record<string, number>, expected?: Record<string, number | null>) => catalogCall<{saved: boolean; answers?: Record<string, number>}>('saveAttempt', {id, answers, expected});
export const finishAttempt = (id: string, answers: Record<string, number>, expected?: Record<string, number | null>) => catalogCall<{score: number}>('finishAttempt', {id, answers, expected});
export const listAttempts = (cursor?: string) => catalogCall<Page<BankAttemptSummary>>('listAttempts', {cursor});

export async function uploadPdf(paperId: string, file: File, name: 'exam' | 'answer'): Promise<string> {
  if ((file.type && file.type !== 'application/pdf') || !file.name.toLowerCase().endsWith('.pdf') || file.size > 20 * 1024 * 1024 || file.size === 0) throw new Error('Selecione um PDF de até 20 MB.');
  const {path, uploadUrl} = await catalogCall<{path: string; uploadUrl: string}>('createPdfUpload', {paperId, kind: name});
  const response = await fetch(uploadUrl, {method: 'PUT', headers: {'Content-Type': 'application/pdf'}, body: file});
  if (!response.ok) throw new Error('Não foi possível enviar o PDF. Tente novamente.');
  return path;
}

export const pdfUrl = (path: string) => {
  const match = /^papers\/([A-Za-z0-9_-]+)\/(exam|answer)-[A-Za-z0-9_-]+\.pdf$/.exec(path);
  if (!match) throw new Error('Caminho do PDF inválido.');
  return `${endpoint}?id=${encodeURIComponent(match[1])}&kind=${match[2]}`;
};

export async function downloadPaperPdf(paper: Paper, kind: 'exam' | 'answer' = 'exam'): Promise<File> {
  const path = kind === 'exam' ? paper.pdfPath : paper.answerKeyPath;
  if (!path) throw new Error('Este PDF ainda não foi anexado.');
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre na conta de administrador.');
  const response = await fetch(pdfUrl(path), {headers: {Authorization: `Bearer ${token}`}});
  if (!response.ok) throw new Error('Não foi possível abrir o PDF salvo. Tente novamente.');
  const name = kind === 'exam' ? paper.title : `${paper.title} - gabarito`;
  return new File([await response.blob()], `${name}.pdf`, {type: 'application/pdf'});
}
