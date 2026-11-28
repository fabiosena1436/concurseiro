import {auth} from './firebase';
import type {StudyConfig, StudyQuestion, StudySession, StudyOverview} from '../types/study';

const endpoint = import.meta.env.VITE_STUDY_ENDPOINT || 'https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/study';

async function call<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre na sua conta para estudar.');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
    body: JSON.stringify({data: {action, ...input}}),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload && typeof payload === 'object' && 'error' in payload ? payload.error : null;
    const message = error && typeof error === 'object' && 'message' in error ? error.message : null;
    throw new Error(typeof message === 'string' ? message : 'Não foi possível concluir a operação.');
  }
  if (!payload || typeof payload !== 'object' || !('data' in payload)) throw new Error('Resposta inválida do servidor.');
  return payload.data as T;
}

export const startStudy = (config: StudyConfig) => call<{id: string}>('start', config);
export const getStudy = (id: string) => call<StudySession>('get', {id});
export const answerStudy = (id: string, questionId: string, selectedAnswer: number) => call<StudyQuestion | {saved: true}>('answer', {id, questionId, selectedAnswer});
export const finishStudy = (id: string) => call<StudySession>('finish', {id});
export const getStudyOverview = () => call<StudyOverview>('overview');
export const markStudyQuestion = (id: string, questionId: string) => call<{marked: string[]}>('mark', {id, questionId});
