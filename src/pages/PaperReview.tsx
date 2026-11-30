import {useCallback, useEffect, useState} from 'react';
import {Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, Checkbox, Chip, FormControlLabel, Link, MenuItem, Stack, TextField, Typography} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {deleteQuestion, getPaper, listQuestions, savePaper, saveQuestion, suggestExplanations} from '../services/catalogService';
import type {BankQuestion, Paper} from '../types/catalog';

const unresolved = (value: string | undefined) => !value?.trim() || value.trim().toLocaleLowerCase('pt-BR') === 'a confirmar';
const questionReady = (q: BankQuestion): boolean => !!q.sourceText.trim() && q.sourceText.length <= 20000 && !!q.text.trim() && q.text.length <= 5000 && !unresolved(q.subject) && !unresolved(q.topic) && !!q.explanation.trim() && q.explanation.length <= 3000 && Number.isInteger(q.correctAnswer) && q.options.length === (q.format === 'multiple' ? 5 : 2) && q.options.every(option => !!option.trim() && option.length <= 1000) && (q.format !== 'true_false' || (q.options[0] === 'Certo' && q.options[1] === 'Errado')) && !q.warnings.some(warning => !/^(Gabarito e justificativa ainda não verificados\.|Gabarito final oficial identificado; justificativa ainda não verificada\.)$/.test(warning));
const paperReady = (paper: Paper) => !!paper.pdfPath && paper.rightsConfirmed === true && ![paper.title, paper.banca, paper.concurso, paper.orgao, paper.tipo, paper.cargo, paper.escolaridade].some(unresolved) && paper.materias.length > 0 && paper.materias.every(item => !unresolved(item));

async function allQuestions(paperId: string, status: 'draft' | 'published' | 'archived') {
  const items: BankQuestion[] = [];
  let cursor: string | undefined;
  do {
    const page = await listQuestions({paperId}, cursor, status === 'published' ? undefined : status);
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return items;
}

export function PaperReview({paperId, onOpenEditor, onChanged, onBack}: {paperId: string; onOpenEditor: (paper: Paper) => void; onChanged: () => void; onBack: () => void}) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'ready'>('all');
  const [progress, setProgress] = useState('');
  const load = useCallback(async () => {
    const [nextPaper, drafts, published, archived] = await Promise.all([getPaper(paperId), allQuestions(paperId, 'draft'), allQuestions(paperId, 'published'), allQuestions(paperId, 'archived')]);
    setPaper(nextPaper);
    setQuestions([...drafts, ...published, ...archived].sort((a, b) => (Number(a.number) || 9999) - (Number(b.number) || 9999)));
  }, [paperId]);
  useEffect(() => {void load().catch(e => setError(e instanceof Error ? e.message : String(e)));}, [load]);
  const run = async (operation: () => Promise<void>) => {setBusy(true); setError(''); setMessage(''); try {await operation(); await load(); onChanged();} catch (e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}};
  const updateQuestion = (id: string, patch: Partial<BankQuestion>) => setQuestions(items => items.map(q => q.id === id ? {...q, ...patch} : q));
  const saveDraft = (q: BankQuestion) => void run(async () => {await saveQuestion({...q, status: 'draft'}); setEditing(null); setMessage('Questão salva para revisão.');});
  const prepareExplanations = () => void run(async () => {
    const pending = questions.filter(q => q.status === 'draft' && Number.isInteger(q.correctAnswer) && !q.explanation.trim());
    if (!pending.length) throw new Error('Nenhuma questão com gabarito confirmado aguarda justificativa.');
    let prepared = 0;
    let unresolvedCount = 0;
    const saveSuggestions = async (batch: BankQuestion[]) => {
      const result = await suggestExplanations(paperId, batch.map(q => q.id));
      for (const suggestion of result.suggestions) {
        const q = batch.find(item => item.id === suggestion.id);
        if (!q) continue;
        if (!suggestion.explanation) {
          unresolvedCount++;
          const reason = `Análise da IA: ${suggestion.warning || 'Não foi possível justificar a resposta com segurança.'}`;
          if (!q.warnings.includes(reason)) await saveQuestion({...q, warnings: [...q.warnings, reason], status: 'draft'});
          continue;
        }
        const warnings = suggestion.warning ? [...new Set([...q.warnings.filter(warning => !warning.startsWith('Análise da IA: ')), suggestion.warning])] : q.warnings.filter(warning => !warning.startsWith('Análise da IA: '));
        await saveQuestion({...q, explanation: suggestion.explanation, warnings, status: 'draft'});
        prepared++;
      }
    };
    try {
      for (let index = 0; index < pending.length; index += 2) {
        setProgress(`IA preparando justificativas: ${Math.min(index + 2, pending.length)} de ${pending.length} questões...`);
        const batch = pending.slice(index, index + 2);
        try {await saveSuggestions(batch);}
        catch (batchError) {
          if (batch.length === 1) throw batchError;
          for (const question of batch) await saveSuggestions([question]);
        }
      }
    } finally {setProgress('');}
    setMessage(`${prepared} justificativas preparadas pela IA. ${unresolvedCount ? `${unresolvedCount} questões exigem análise adicional. ` : ''}Confira cada uma antes de publicar.`);
  });
  const publish = () => void run(async () => {
    if (!paper) return;
    if (!paperReady(paper)) throw new Error('Complete os dados e confirme o direito de disponibilizar o PDF antes de publicar.');
    const batch = questions.filter(q => selected.includes(q.id) && q.status === 'draft');
    if (!batch.length || batch.some(q => !questionReady(q))) throw new Error('Selecione apenas questões completas, com gabarito e justificativa conferidos.');
    if (paper.status !== 'published') await savePaper({...paper, status: 'published'});
    let done = 0;
    try {
      for (const q of batch) {
        const warnings = q.warnings.filter(warning => !/^(Gabarito e justificativa ainda não verificados\.|Gabarito final oficial identificado; justificativa ainda não verificada\.)$/.test(warning));
        await saveQuestion({...q, status: 'published', warnings});
        done++;
      }
    } catch (e) {throw new Error(`${done} de ${batch.length} questões publicadas. ${e instanceof Error ? e.message : String(e)}`);}
    setSelected([]); setConfirmed(false); setMessage(`${done} questões publicadas no banco.`);
  });
  if (!paper) return <Alert severity={error ? 'error' : 'info'}>{error || 'Carregando prova e questões...'}</Alert>;
  const drafts = questions.filter(q => q.status === 'draft');
  const ready = drafts.filter(questionReady);
  const shown = questions.filter(q => filter === 'all' || (filter === 'ready' ? q.status === 'draft' && questionReady(q) : q.status === 'draft' && !questionReady(q)));
  return <Stack gap={2.5}>
    <Box><Button sx={{mb: 1, px: 0}} onClick={onBack}>Escolher outra prova</Button><Typography variant="overline" color="primary" sx={{display: 'block'}}>REVISÃO DA PROVA</Typography><Typography component="h2" variant="h4" fontWeight={800}>{paper.title} ({paper.year})</Typography><Typography color="text.secondary">Confira os dados e as questões nesta página. Edite apenas os itens que precisarem de ajuste.</Typography></Box>
    {error && <Alert severity="error">{error}</Alert>}{message && <Alert severity="success">{message}</Alert>}
    <Card variant="outlined"><CardContent><Stack direction={{xs: 'column', md: 'row'}} justifyContent="space-between" gap={2}><Box><Typography variant="h6">Dados da prova</Typography><Typography>{paper.banca} · {paper.cargo} · {paper.orgao}</Typography><Typography color="text.secondary">{paper.materias.join(', ')} · {paper.status === 'published' ? 'Publicada' : 'Rascunho privado'}</Typography>{paper.sourceUrl && <Link href={paper.sourceUrl} target="_blank" rel="noopener noreferrer" sx={{overflowWrap: 'anywhere'}}>Abrir fonte original</Link>}</Box><Stack gap={1} alignItems="flex-start">{!paperReady(paper) && <Chip color="warning" label="Dados ou direitos pendentes"/>}<Button variant="outlined" onClick={() => onOpenEditor(paper)}>Editar dados e PDF</Button></Stack></Stack></CardContent></Card>
    <Stack direction="row" flexWrap="wrap" gap={1}><Chip label={`${questions.length} questões encontradas`}/><Chip color="success" label={`${ready.length} prontas para sua conferência`}/><Chip color="warning" label={`${drafts.length - ready.length} com pendências`}/><Chip label={`${questions.filter(q => q.status === 'published').length} publicadas`}/></Stack>
    <Card variant="outlined"><CardContent><Typography variant="h6">Assistente de revisão</Typography><Typography color="text.secondary">Com gabarito confirmado, a IA prepara justificativas em lotes e alterna entre os provedores configurados quando um limite é atingido. Respostas sem gabarito permanecem pendentes.</Typography><Button sx={{mt: 1}} variant="outlined" disabled={busy || !drafts.some(q => Number.isInteger(q.correctAnswer) && !q.explanation.trim())} onClick={prepareExplanations}>{busy && progress ? 'Preparando...' : 'Preparar justificativas com IA'}</Button>{progress && <Alert severity="info" sx={{mt: 1}}>{progress}</Alert>}</CardContent></Card>
    <Stack direction="row" flexWrap="wrap" gap={1}><Button variant={filter === 'all' ? 'contained' : 'outlined'} onClick={() => setFilter('all')}>Todas</Button><Button variant={filter === 'pending' ? 'contained' : 'outlined'} onClick={() => setFilter('pending')}>Pendentes</Button><Button variant={filter === 'ready' ? 'contained' : 'outlined'} onClick={() => setFilter('ready')}>Prontas</Button></Stack>
    {shown.length === 0 && <Alert severity="info">Nenhuma questão neste filtro.</Alert>}
    {shown.map(q => <Accordion key={q.id} disableGutters variant="outlined" sx={{'&:before': {display: 'none'}}}><AccordionSummary expandIcon={<ExpandMoreIcon/>} aria-controls={`questao-${q.id}`}><Stack direction="row" gap={1} alignItems="center" sx={{width: '100%', pr: 1}}>{q.status === 'draft' && <Checkbox size="small" checked={selected.includes(q.id)} disabled={!questionReady(q)} onClick={e => e.stopPropagation()} onChange={e => setSelected(previous => e.target.checked ? [...previous, q.id] : previous.filter(id => id !== q.id))} inputProps={{'aria-label': `Selecionar questão ${q.number || q.id}`}}/>}<Typography fontWeight={700} sx={{flex: 1}}>Questão {q.number || 'sem número'} · {q.subject || 'Matéria pendente'}</Typography><Chip size="small" color={q.status === 'published' ? 'primary' : questionReady(q) ? 'success' : 'warning'} label={q.status === 'published' ? 'Publicada' : questionReady(q) ? 'Pronta' : 'Pendente'}/></Stack></AccordionSummary><AccordionDetails id={`questao-${q.id}`}><Stack gap={2}>{q.contextText && <Alert severity="info" sx={{whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto'}}><strong>Texto base:</strong>{'\n'}{q.contextText}</Alert>}<Typography sx={{whiteSpace: 'pre-wrap'}}>{q.text}</Typography>{q.options.map((option, index) => <Typography key={index} color={q.correctAnswer === index ? 'success.dark' : 'text.primary'} fontWeight={q.correctAnswer === index ? 700 : 400}>{String.fromCharCode(65 + index)}. {option}</Typography>)}<Typography><strong>Gabarito:</strong> {q.correctAnswer === null ? 'Não confirmado' : String.fromCharCode(65 + q.correctAnswer)}</Typography><Typography sx={{whiteSpace: 'pre-wrap'}}><strong>Justificativa sugerida:</strong> {q.explanation || 'Pendente'}</Typography><Box component="details" sx={{p: 1.5, bgcolor: 'action.hover', borderRadius: 1}}><Box component="summary" sx={{cursor: 'pointer', fontWeight: 700}}>Comparar com o trecho original da prova</Box><Typography variant="body2" sx={{whiteSpace: 'pre-wrap', mt: 1, maxHeight: 300, overflow: 'auto'}}>{q.sourceText}</Typography>{q.observations && <Typography variant="caption" sx={{display: 'block', mt: 1}}>{q.observations}</Typography>}</Box>{q.warnings.length > 0 && <Alert severity="warning">{q.warnings.join(' · ')}</Alert>}{editing === q.id ? <Stack gap={1.5}><TextField label="Enunciado" value={q.text} onChange={e => updateQuestion(q.id, {text: e.target.value})} multiline minRows={2}/>{q.options.map((option, index) => <TextField key={index} label={`Alternativa ${String.fromCharCode(65 + index)}`} value={option} onChange={e => updateQuestion(q.id, {options: q.options.map((value, i) => i === index ? e.target.value : value)})}/>)}<TextField select label="Gabarito conferido" value={q.correctAnswer ?? ''} onChange={e => updateQuestion(q.id, {correctAnswer: e.target.value === '' ? null : Number(e.target.value)})}><MenuItem value="">Pendente</MenuItem>{q.options.map((_, index) => <MenuItem key={index} value={index}>{String.fromCharCode(65 + index)}</MenuItem>)}</TextField><TextField label="Justificativa" value={q.explanation} onChange={e => updateQuestion(q.id, {explanation: e.target.value})} multiline minRows={3}/><Stack direction={{xs: 'column', sm: 'row'}} gap={1}><TextField label="Matéria" value={q.subject} onChange={e => updateQuestion(q.id, {subject: e.target.value})} fullWidth/><TextField label="Assunto" value={q.topic} onChange={e => updateQuestion(q.id, {topic: e.target.value})} fullWidth/></Stack><TextField label="Avisos, um por linha" value={q.warnings.join('\n')} onChange={e => updateQuestion(q.id, {warnings: e.target.value.split('\n').map(value => value.trim()).filter(Boolean)})} multiline minRows={2}/><Stack direction="row" gap={1}><Button variant="contained" disabled={busy} onClick={() => saveDraft(q)}>Salvar ajuste</Button><Button onClick={() => setEditing(null)}>Fechar edição</Button></Stack></Stack> : <Stack direction="row" gap={1}><Button onClick={() => setEditing(q.id)}>Editar questão</Button>{q.status === 'draft' && <Button color="error" disabled={busy} onClick={() => {if (window.confirm(`Arquivar questão ${q.number || ''}?`)) void run(async () => {await deleteQuestion(q.id); setMessage('Questão arquivada.');});}}>Arquivar</Button>}</Stack>}</Stack></AccordionDetails></Accordion>)}
    <Card variant="outlined" sx={{borderColor: 'primary.main'}}><CardContent><Typography variant="h6">Publicar no banco</Typography><Typography color="text.secondary">Selecione as questões completas acima. A prova e as questões selecionadas serão publicadas juntas nesta etapa.</Typography><Button sx={{mt: 1}} disabled={!ready.length} onClick={() => setSelected(ready.map(q => q.id))}>Selecionar todas as prontas</Button><FormControlLabel sx={{display: 'block', mt: 1}} control={<Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>} label="Conferi enunciados, alternativas, gabaritos e justificativas das questões selecionadas"/><Button variant="contained" disabled={busy || !confirmed || !selected.length || !paperReady(paper)} onClick={publish}>Publicar {selected.length} {selected.length === 1 ? 'questão' : 'questões'}</Button></CardContent></Card>
  </Stack>;
}
