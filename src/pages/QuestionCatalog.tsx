import {useEffect, useRef, useState} from 'react';
import {Link, useLocation, useNavigate, useSearchParams, useParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Container, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, Radio, RadioGroup, Stack, TextField, Typography} from '@mui/material';
import {UnsavedAnswersDialog} from '../components/common/UnsavedAnswersDialog';
import {countQuestions, finishAttempt, getAttempt, getQuestion, listAttempts, listQuestions, saveAttempt, startFilteredAttempt, studyHint} from '../services/catalogService';
import {useAuth} from '../hooks/useAuth';
import type {BankAttempt, BankAttemptSummary, BankQuestion, CatalogFilters} from '../types/catalog';
import {optionText, originalStatement} from '../utils/questionDisplay';

export function QuestionCatalog() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<CatalogFilters>(params.get('paperId') ? {paperId: params.get('paperId')!} : {});
  const [items, setItems] = useState<BankQuestion[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  const [quantity, setQuantity] = useState(10);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const {user} = useAuth();
  const navigate = useNavigate();
  const search = async (next?: string, selected = filters) => {setBusy(true); setError(''); try {const [page, total] = await Promise.all([listQuestions(selected, next), countQuestions(selected)]); setItems(prev => next ? [...prev, ...page.items] : page.items); setCursor(page.nextCursor); setCount(total.count);} catch(e) {setError(e instanceof Error ? e.message : 'Falha na busca.');} finally {setBusy(false);}};
  useEffect(() => {void search(); /* initial query */}, []); // eslint-disable-line react-hooks/exhaustive-deps
  const field = (key: keyof CatalogFilters, label: string) => <TextField label={label} size="small" value={filters[key] ?? ''} onChange={e => setFilters({...filters, [key]: e.target.value})} />;
  const start = async () => {if (!user) {void navigate('/login'); return;} setBusy(true); setError(''); try {const result = await startFilteredAttempt(filters, Math.min(quantity, count)); void navigate(`/treinos/${result.id}`);} catch(e) {setError(e instanceof Error ? e.message : 'Não foi possível iniciar.'); setBusy(false);}};
  return <Container maxWidth="lg" sx={{py: 4}}><Typography variant="h4" component="h1" gutterBottom>Banco de questões revisadas</Typography><Typography color="text.secondary" sx={{mb: 3}}>Questões de provas reais, revisadas antes da publicação.</Typography>
    <Stack direction="row" flexWrap="wrap" gap={1.5} sx={{mb: 2}}>{field('banca','Banca')}{field('tipo','Tipo')}{field('orgao','Órgão')}{field('cargo','Cargo')}{field('subject','Matéria')}{field('escolaridade','Escolaridade')}<TextField label="Ano" type="number" size="small" value={filters.year ?? ''} onChange={e => setFilters({...filters, year: e.target.value ? Number(e.target.value) : undefined})}/>{field('paperId','ID da prova')}</Stack>
    <Stack direction="row" gap={1} sx={{mb: 2}}><Button variant="contained" onClick={() => void search()} disabled={busy}>Buscar</Button><Button onClick={() => {setFilters({}); void search(undefined, {});}}>Limpar filtros</Button></Stack>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}<Typography sx={{mb: 2}}>{count} questões disponíveis</Typography>
    {count > 0 && <Stack direction="row" gap={1} alignItems="center" sx={{mb: 3}}><TextField type="number" label="Quantidade no treino" size="small" value={quantity} onChange={e => setQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} inputProps={{min: 1, max: 50}}/><Button variant="contained" disabled={busy} onClick={() => void start()}>Iniciar treino</Button></Stack>}
    {!busy && !items.length && !error && <Alert severity="info">Nenhuma questão encontrada. Ajuste ou limpe os filtros.</Alert>}
    <Stack gap={2}>{items.map(q => <Card key={q.id}><CardContent><Typography variant="body2" color="text.secondary">{q.banca} · {q.year} · {q.subject} · {q.topic}</Typography><Typography variant="h6" sx={{my: 1}}>{q.text}</Typography><Button component={Link} to={`/questoes/${q.id}`}>Estudar questão</Button></CardContent></Card>)}</Stack>{cursor && <Button sx={{mt: 2}} disabled={busy} onClick={() => void search(cursor)}>Carregar mais</Button>}
  </Container>;
}

export function BankQuestionDetails() {
  const {id = ''} = useParams();
  return <BankQuestionDetailsView key={id} id={id}/>;
}

function BankQuestionDetailsView({id}: {id: string}) {
  const [q, setQ] = useState<BankQuestion | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    void getQuestion(id).then(question => {if (active) setQ(question);})
      .catch(cause => {if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar a questão.');});
    return () => {active = false;};
  }, [id, reload]);
  if (!q) return <Container sx={{py: 4}}>{error ? <Alert severity="error" action={<Button color="inherit" onClick={() => {setError(''); setReload(value => value + 1);}}>Tentar novamente</Button>}>{error}</Alert> : 'Carregando questão...'}</Container>;
  return <Container maxWidth="md" sx={{py: 4}}>{error && <Alert severity="error">{error}</Alert>}{q && <><Typography variant="h4" component="h1">Questão {q.number || ''}</Typography><Typography color="text.secondary">{q.subject} · {q.topic} · {q.banca} · {q.year}</Typography>{(q.contextText || originalStatement(q)) && <Box sx={{my: 3, p: 2.5, bgcolor: 'grey.100', whiteSpace: 'pre-wrap', borderLeft: '4px solid', borderColor: 'primary.main'}}><Typography fontWeight={700} sx={{mb: 1}}>{q.contextText ? 'Texto base' : 'Enunciado original da prova'}</Typography><Typography>{q.contextText || originalStatement(q)}</Typography></Box>}<Typography variant="h6" sx={{my: 3}}>{q.text}</Typography><RadioGroup value={selected ?? ''} onChange={e => setSelected(Number(e.target.value))}>{q.options.map((option, i) => <FormControlLabel key={i} value={i} control={<Radio/>} label={`${String.fromCharCode(65+i)}. ${optionText(option, i)}`} disabled={revealed}/>)}</RadioGroup><Button variant="contained" onClick={() => setRevealed(true)} disabled={revealed} sx={{mt: 2}}>{revealed ? 'Correção exibida' : 'Revelar correção'}</Button>{revealed && <Alert severity={selected === q.correctAnswer ? 'success' : 'info'} sx={{mt: 2}}><strong>Gabarito: {String.fromCharCode(65 + (q.correctAnswer ?? 0))}. {optionText(q.options[q.correctAnswer ?? 0], q.correctAnswer ?? 0)}</strong><br/>{q.explanation}</Alert>}<StudyAssistant questionId={q.id}/><Box sx={{mt: 2}}><Button component={Link} to={`/provas/${q.paperId}`}>Ver prova de origem</Button>{q.adapted && <Typography variant="body2">Questão adaptada da fonte.</Typography>}</Box></>}</Container>;
}

function StudyAssistant({questionId}: {questionId: string}) {
  const {user} = useAuth();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  const [message, setMessage] = useState('');
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true); setError('');
    try {setHint((await studyHint(questionId, message)).hint);} catch (e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  return <Card variant="outlined" sx={{mt: 3, bgcolor: '#f4faf7'}}><CardContent><Typography variant="h6" fontWeight={700}>Assistente de estudo</Typography><Typography variant="body2" color="text.secondary" sx={{mb: 2}}>Peça uma dica para raciocinar antes de conferir o gabarito. Até 20 dicas por dia por conta.</Typography><TextField label="Em que parte você travou?" value={message} onChange={e => setMessage(e.target.value.slice(0, 500))} fullWidth multiline minRows={2}/><Button sx={{mt: 2}} variant="outlined" disabled={busy || !user} onClick={() => void ask()}>{busy ? 'Pensando...' : 'Pedir dica'}</Button>{!user && <Button component={Link} to="/login" state={{returnTo}} sx={{mt: 2}}>Entrar para usar</Button>}{error && <Alert severity="error" sx={{mt: 2}}>{error}</Alert>}{hint && <Alert severity="info" sx={{mt: 2}}>{hint}</Alert>}</CardContent></Card>;
}

export function BankTraining() {
  const {id = ''} = useParams();
  return <BankTrainingView key={id} id={id}/>;
}

function BankTrainingView({id}: {id: string}) {
  const [attempt, setAttempt] = useState<BankAttempt | null>(null);
  const [pending, setPending] = useState<Record<string, number>>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'finish' | 'load' | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const requestInFlight = useRef(false);
  useEffect(() => {
    let active = true;
    void getAttempt(id).then(data => {if (active) setAttempt(data);})
      .catch(cause => {if (active) setError(cause instanceof Error ? cause.message : 'Falha ao carregar o treino.');});
    return () => {active = false;};
  }, [id]);

  const refresh = async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy('load');
    setError('');
    try {
      const data = await getAttempt(id);
      setAttempt(data);
      setPending(changes => data.status === 'completed' ? {} : Object.fromEntries(
        Object.entries(changes).filter(([questionId, answer]) => data.answers?.[questionId] !== answer),
      ));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao atualizar o treino.');
    } finally {
      requestInFlight.current = false;
      setBusy(null);
    }
  };
  if (!attempt) return <Container sx={{py: 4}}>{error ? <Alert severity="error" action={<Button color="inherit" disabled={Boolean(busy)} onClick={() => void refresh()}>Tentar novamente</Button>}>{error}</Alert> : 'Carregando treino...'}</Container>;

  const q = attempt.snapshot[index];
  if (!q) return <Container sx={{py: 4}}><Alert severity="error">Este treino não contém questões disponíveis.</Alert></Container>;
  const saved = attempt.answers || {};
  const answers = {...saved, ...pending};
  const pendingCount = Object.keys(pending).length;
  const answeredCount = attempt.snapshot.filter(item => answers[item.id] !== undefined).length;
  const completed = attempt.status === 'completed';
  const statement = originalStatement(q);
  const expected = (changes: Record<string, number>) => Object.fromEntries(Object.keys(changes).map(questionId => [questionId, saved[questionId] ?? null]));

  const persist = async (changes: Record<string, number>) => {
    if (requestInFlight.current || completed || !Object.keys(changes).length) return;
    requestInFlight.current = true;
    setBusy('save');
    setError('');
    try {
      const result = await saveAttempt(id, changes, expected(changes));
      if (!result.saved) throw new Error('O servidor ainda não confirmou o salvamento.');
      setAttempt({...attempt, answers: result.answers ?? {...saved, ...changes}});
      setPending({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a seleção.');
    } finally {
      requestInFlight.current = false;
      setBusy(null);
    }
  };
  const select = (value: number) => {
    if (requestInFlight.current || completed) return;
    const changes = {...pending, [q.id]: value};
    if (saved[q.id] === value && !Object.hasOwn(pending, q.id)) delete changes[q.id];
    setPending(changes);
    setError('');
    void persist(changes);
  };
  const finish = async () => {
    if (requestInFlight.current || completed) return;
    requestInFlight.current = true;
    setConfirmFinish(false);
    setBusy('finish');
    setError('');
    try {
      await finishAttempt(id, pending, expected(pending));
      setAttempt(await getAttempt(id));
      setPending({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar a entrega.');
    } finally {
      requestInFlight.current = false;
      setBusy(null);
    }
  };

  return <Container maxWidth="md" sx={{py: 4}}>
    <UnsavedAnswersDialog pending={!completed && pendingCount > 0}/>
    <Typography variant="h4" component="h1">{completed ? 'Resultado do treino' : 'Treino de questões'}</Typography>
    {error && <Alert severity="error" sx={{mt: 2}} action={<Button color="inherit" disabled={Boolean(busy)} onClick={() => void refresh()}>Atualizar respostas salvas</Button>}>{error}</Alert>}
    {completed && <Alert severity="success" sx={{my: 2}}>Acertos: {attempt.score?.toFixed(1)}%. O resultado mostra as respostas e a correção registradas nesta tentativa.</Alert>}
    <Typography sx={{my: 2}}>Questão {index + 1} de {attempt.snapshot.length} · {q.subject} · {q.topic}</Typography>
    {(q.contextText || statement) && <Box sx={{my: 2, p: 2.5, bgcolor: 'grey.100', whiteSpace: 'pre-wrap', borderLeft: '4px solid', borderColor: 'primary.main'}}>
      <Typography fontWeight={700} sx={{mb: 1}}>{q.contextText ? 'Texto base' : 'Enunciado original da prova'}</Typography>
      <Typography>{q.contextText || statement}</Typography>
    </Box>}
    <Typography variant="h6" component="h2" id="training-question">{q.text}</Typography>
    <RadioGroup aria-labelledby="training-question" value={answers[q.id] ?? ''} onChange={e => select(Number(e.target.value))}>
      {q.options.map((option, i) => <FormControlLabel key={i} value={i} control={<Radio/>} disabled={completed || Boolean(busy)} label={`${String.fromCharCode(65 + i)}. ${optionText(option, i)}`}/>)}
    </RadioGroup>
    {!completed && <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{mt: 1}}>
      <Typography role="status" variant="body2" color={pendingCount ? 'warning.main' : 'text.secondary'}>
        {busy === 'save' ? 'Salvando resposta…' : pendingCount ? `${pendingCount} ${pendingCount === 1 ? 'resposta aguarda' : 'respostas aguardam'} confirmação.` : saved[q.id] !== undefined ? 'Resposta salva.' : 'A seleção é salva automaticamente.'}
      </Typography>
      {pendingCount > 0 && busy !== 'save' && <Button size="small" disabled={Boolean(busy)} onClick={() => void persist(pending)}>Tentar salvar</Button>}
    </Stack>}
    {!completed && <StudyAssistant key={q.id} questionId={q.id}/>}
    {completed && <Alert severity={answers[q.id] === q.correctAnswer ? 'success' : 'info'} sx={{mt: 2}}>
      <strong>Gabarito: {String.fromCharCode(65 + (q.correctAnswer ?? 0))}. {optionText(q.options[q.correctAnswer ?? 0], q.correctAnswer ?? 0)}</strong><br/>
      {q.explanation}<br/><Link to={`/provas/${q.paperId}`}>Ver prova de origem</Link>
    </Alert>}
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{mt: 3}}>
      <Button disabled={Boolean(busy) || index === 0} onClick={() => setIndex(index - 1)}>Anterior</Button>
      <Button disabled={Boolean(busy) || index >= attempt.snapshot.length - 1} onClick={() => setIndex(index + 1)}>Próxima</Button>
      {!completed && <Button variant="contained" disabled={Boolean(busy)} onClick={() => setConfirmFinish(true)}>{busy === 'finish' ? 'Entregando…' : 'Concluir treino'}</Button>}
    </Stack>
    <Dialog open={confirmFinish} onClose={() => setConfirmFinish(false)} aria-labelledby="training-finish-title">
      <DialogTitle id="training-finish-title">Entregar treino?</DialogTitle>
      <DialogContent><DialogContentText>
        Você selecionou respostas para {answeredCount} de {attempt.snapshot.length} questões.
        {pendingCount > 0 && ' A entrega inclui as seleções ainda pendentes de gravação.'}
      </DialogContentText></DialogContent>
      <DialogActions><Button onClick={() => setConfirmFinish(false)}>Continuar respondendo</Button><Button variant="contained" disabled={Boolean(busy)} onClick={() => void finish()}>Entregar</Button></DialogActions>
    </Dialog>
  </Container>;
}

export function BankHistory() {
  const [items, setItems] = useState<BankAttemptSummary[]>([]); const [error, setError] = useState(''); const [cursor, setCursor] = useState<string | null>(null);
  const load = (next?: string) => {void listAttempts(next).then(x => {setItems(prev => next ? [...prev, ...x.items] : x.items); setCursor(x.nextCursor);}).catch(e => setError(String(e)));};
  useEffect(() => {load();}, []);
  return <Container maxWidth="md" sx={{py: 4}}><Typography variant="h4" component="h1" gutterBottom>Histórico de treinos</Typography>{error && <Alert severity="error">{error}</Alert>}{!items.length && !error && <Typography>Nenhum treino iniciado.</Typography>}<Stack gap={1}>{items.map(a => <Card key={a.id}><CardContent><Typography>{a.questionIds.length} {a.questionIds.length === 1 ? 'questão' : 'questões'} · {a.status === 'completed' ? `${a.score?.toFixed(1)}% de acertos` : 'Em andamento'}</Typography><Typography variant="body2">{a.createdAt ? new Date(a.createdAt).toLocaleString('pt-BR') : ''}</Typography><Button component={Link} to={`/treinos/${a.id}`}>{a.status === 'completed' ? 'Revisar' : 'Retomar'}</Button></CardContent></Card>)}</Stack>{cursor && <Button sx={{mt: 2}} onClick={() => load(cursor)}>Carregar mais</Button>}</Container>;
}

