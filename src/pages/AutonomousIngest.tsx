import {useEffect, useState} from 'react';
import {Alert, Button, Card, CardContent, Chip, Link, Stack, Typography} from '@mui/material';
import {getIngestStatus, getPaper, pauseIngest, rejectIngestJob, resumeIngest, retryIngestJob, runIngestOnce} from '../services/catalogService';
import type {IngestJob, IngestStatus} from '../services/catalogService';
import type {Paper} from '../types/catalog';

const phaseLabels = {running: 'Buscando e importando rascunhos', awaiting_review: 'Aguardando sua revisão', paused: 'Pausado pelo administrador'};
const jobLabels: Record<IngestJob['status'], string> = {extracting: 'Em processamento', ready: 'Pronto para revisão', reviewed: 'Revisado', quota: 'Cota de IA atingida', skipped: 'PDF não processado', failed: 'Falha no bloco', rejected: 'Descartado'};
const skippedMessages: Record<string, string> = {
  busy: 'Já existe um bloco em processamento.',
  paused: 'A importação está pausada.',
  awaiting_review: 'A rodada aguarda revisão.',
  'awaiting-review': 'Os lotes prontos aguardam revisão.',
  'no-official-pdf': 'Nenhum PDF elegível aguarda importação.',
  'invalid-pdf': 'O arquivo da fonte não pôde ser processado. Veja o motivo nos lotes.',
  'source-failed': 'Falha ao preparar um lote. Veja o motivo nos lotes.',
};

export function AutonomousIngest({onSelect}: {onSelect: (paper: Paper) => void}) {
  const [status, setStatus] = useState<IngestStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const refresh = async () => setStatus(await getIngestStatus());
  useEffect(() => {void refresh().catch(cause => setError(String(cause)));}, []);
  const act = async (job: () => Promise<unknown>, success: string) => {
    setBusy(true); setError(''); setMessage('');
    try {await job(); await refresh(); setMessage(success);}
    catch (cause) {setError(cause instanceof Error ? cause.message : String(cause));}
    finally {setBusy(false);}
  };
  const runBlock = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await runIngestOnce();
      await refresh();
      if (result.error) setError(result.error);
      else if (result.skipped) setMessage(skippedMessages[result.skipped] ?? 'A rotina não processou um bloco nesta execução.');
      else setMessage(`Bloco ${result.chunk} de ${result.totalChunks} processado.${result.ready ? ' Lote disponível para revisão.' : ''}`);
    } catch (cause) {setError(cause instanceof Error ? cause.message : String(cause));}
    finally {setBusy(false);}
  };
  return <Stack gap={2} sx={{maxWidth: 1000}}>
    <Typography variant="h6" fontWeight={800}>Assistente de acervo</Typography>
    <Typography color="text.secondary">A rotina busca PDFs oficiais da fila, lê a prova e usa Gemini, Groq ou OpenRouter para organizar questões. Tudo fica privado em rascunho. Letras e justificativas sem fonte verificada continuam pendentes.</Typography>
    {error && <Alert severity="error">{error}</Alert>}{message && <Alert severity="success">{message}</Alert>}
    {status && <Card variant="outlined"><CardContent sx={{p: 3}}><Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" alignItems={{sm: 'center'}} gap={2}><Stack gap={1}><Chip label={phaseLabels[status.phase]} color={status.phase === 'running' ? 'success' : 'warning'} sx={{alignSelf: 'flex-start'}}/><Typography variant="body2" color="text.secondary">{status.completedInCycle} de {status.maxPapersPerCycle} provas nesta rodada · execução a cada 15 minutos{status.lastRunAt ? ` · última: ${new Date(status.lastRunAt).toLocaleString('pt-BR')}` : ''}</Typography></Stack><Stack direction="row" flexWrap="wrap" gap={1}><Button onClick={() => void act(async () => undefined, 'Status atualizado.')} disabled={busy}>Atualizar</Button>{status.phase === 'running' ? <><Button variant="outlined" onClick={() => void act(pauseIngest, 'Importação pausada para novos blocos.') } disabled={busy}>Pausar</Button><Button variant="contained" onClick={() => void runBlock()} disabled={busy}>Processar um bloco agora</Button></> : <Button variant="contained" onClick={() => void act(resumeIngest, 'Nova rodada iniciada.')} disabled={busy}>Continuar após revisão</Button>}</Stack></Stack>{status.lastError && <Alert severity="warning" sx={{mt: 2}}>{status.lastError}</Alert>}</CardContent></Card>}
    {status?.phase === 'awaiting_review' && <Alert severity="info">A próxima rodada começa quando você publicar a prova e suas questões, arquivar as questões que não serão usadas ou descartar cada lote pronto. Confira origem, direitos, alternativas, gabarito e justificativas. A rotina nunca publica por conta própria.</Alert>}
    <Typography variant="h6" fontWeight={800} sx={{mt: 1}}>Lotes encontrados</Typography>
    {status && status.jobs.length === 0 && <Alert severity="info">A rotina ainda não criou rascunhos. Os PDFs oficiais encontrados na busca serão processados gradualmente.</Alert>}
    {status?.jobs.map(job => <Card key={job.id} variant="outlined"><CardContent sx={{p: 2.5}}><Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" gap={1}><Typography fontWeight={800}>{job.title}</Typography><Chip size="small" label={jobLabels[job.status]} color={job.status === 'ready' ? 'success' : job.status === 'failed' || job.status === 'quota' ? 'warning' : 'default'} sx={{alignSelf: 'flex-start'}}/></Stack><Typography variant="body2" color="text.secondary" sx={{mt: 1}}>{job.questionCount} questões do lote · {job.processedBlocks} blocos concluídos{job.provider ? ` · IA: ${job.provider}` : ''}{job.paperStatus ? ` · prova: ${job.paperStatus}` : ''}</Typography><Link href={job.url} target="_blank" rel="noopener noreferrer" sx={{display: 'block', mt: 1, overflowWrap: 'anywhere'}}>{job.url}</Link>{job.issue && <Alert severity="warning" sx={{mt: 1}}>{job.issue}</Alert>}<Stack direction="row" gap={1} flexWrap="wrap" sx={{mt: 2}}>{job.paperId && <Button variant="outlined" disabled={busy} onClick={() => void act(async () => onSelect(await getPaper(job.paperId!)), 'Prova aberta para revisão.')}>Revisar prova e questões</Button>}{['failed', 'skipped'].includes(job.status) && <Button disabled={busy} onClick={() => void act(() => retryIngestJob(job.id), 'Lote preparado para nova tentativa.')}>Tentar novamente</Button>}{['ready', 'failed', 'skipped'].includes(job.status) && <Button color="error" disabled={busy} onClick={() => {if (window.confirm('Descartar este lote da importação automática? O rascunho permanece privado para você excluir, se desejar.')) void act(() => rejectIngestJob(job.id), 'Lote descartado da rodada.');}}>Descartar lote</Button>}</Stack></CardContent></Card>)}
  </Stack>;
}
