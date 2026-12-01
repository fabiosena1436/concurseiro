import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardActionArea, CardContent, Checkbox, Chip, Container, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControl, FormControlLabel, InputLabel, MenuItem, Radio, RadioGroup, Select, Stack, TextField, Typography} from '@mui/material';
import {UnsavedAnswersDialog} from '../components/common/UnsavedAnswersDialog';
import {answerStudy, finishStudy, getStudy, markStudyQuestion, startStudy} from '../services/studyService';
import {nextProgressiveIndex} from '../../supabase/functions/_shared/studyCore.mjs';
import type {StudyConfig, StudyQuestion, StudySession} from '../types/study';

const initialConfig: StudyConfig = {mode: 'learning', concurso: '', cargo: '', banca: 'Outra', subject: '', topic: '', quantity: 10, difficulty: 'intermediate', edital: '', useHistory: true};
const message = (error: unknown) => error instanceof Error ? error.message : 'Ocorreu um erro inesperado.';

export function IntelligentStudy() {
  const [params] = useSearchParams();
  const [config, setConfig] = useState<StudyConfig>(() => ({...initialConfig, concurso: (params.get('concurso') ?? '').slice(0, 100), subject: (params.get('subject') ?? '').slice(0, 100), topic: (params.get('topic') ?? '').slice(0, 100)}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const start = async () => {
    setBusy(true); setError('');
    try {const {id} = await startStudy(config); void navigate(`/estudo-inteligente/sessao/${id}`);} catch (e) {setError(message(e)); setBusy(false);}
  };
  const field = (key: 'concurso' | 'cargo' | 'banca' | 'subject' | 'topic', label: string, required = false) => <TextField label={label} required={required} value={config[key]} onChange={event => setConfig({...config, [key]: event.target.value})} fullWidth inputProps={{maxLength: 100}}/>;
  return <Container maxWidth="md" sx={{py: 4}}>
    <Typography variant="overline" color="primary">Método de Aprendizagem Adaptativa</Typography>
    <Button component={Link} to="/estudo-inteligente" sx={{px: 0, mb: 1}}>Voltar ao espaço de estudo</Button>
    <Typography variant="h4" component="h1" gutterBottom>Exercícios com IA</Typography>
    <Typography color="text.secondary" sx={{mb: 3}}>Estude de forma inteligente. A plataforma identifica suas dificuldades, acompanha sua evolução e prepara exercícios personalizados para ajudar você a conquistar sua aprovação.</Typography>
    <Typography fontWeight={700} sx={{mb: 2}}>Aprenda com seus erros. Evolua a cada questão. Prepare-se para a aprovação.</Typography>
    <Stack direction={{xs: 'column', sm: 'row'}} gap={2} sx={{mb: 3}}>
      {([{id: 'learning', title: 'Modo Aprendizado', detail: 'Responda uma questão por vez e veja a correção imediatamente.'}, {id: 'exam', title: 'Modo Prova', detail: 'Faça a prova com cronômetro e veja o gabarito ao entregar.'}] as const).map(item => (
        <Card key={item.id} variant="outlined" sx={{flex: 1, borderColor: config.mode === item.id ? 'primary.main' : 'divider', borderWidth: 2}}>
          <CardActionArea aria-pressed={config.mode === item.id} disabled={busy} onClick={() => setConfig(current => ({...current, mode: item.id}))} sx={{height: '100%'}}>
            <CardContent><Typography variant="h6">{item.title}</Typography><Typography color="text.secondary">{item.detail}</Typography></CardContent>
          </CardActionArea>
        </Card>
      ))}
    </Stack>
    <Stack gap={2} component="form" onSubmit={event => {event.preventDefault(); void start();}}>
      {field('concurso', 'Concurso', true)}{field('cargo', 'Cargo')}{field('banca', 'Banca organizadora')}{field('subject', 'Disciplina', true)}{field('topic', 'Assunto (opcional)')}
      <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
        <TextField type="number" label="Quantidade de questões" value={config.quantity} onChange={e => setConfig({...config, quantity: Number(e.target.value)})} inputProps={{min: 1, max: 40}} helperText="Sugestões: 5, 10, 20 ou 40. Escolha de 1 a 40." fullWidth required/>
        <FormControl fullWidth><InputLabel id="study-difficulty">Dificuldade</InputLabel><Select labelId="study-difficulty" label="Dificuldade" value={config.difficulty} onChange={e => setConfig({...config, difficulty: e.target.value as StudyConfig['difficulty']})}><MenuItem value="basic">Básico</MenuItem><MenuItem value="intermediate">Intermediário</MenuItem><MenuItem value="advanced">Avançado</MenuItem><MenuItem value="progressive">Progressivo</MenuItem></Select></FormControl>
      </Stack>
      <TextField label="Conteúdo do edital (opcional)" value={config.edital} onChange={e => setConfig({...config, edital: e.target.value})} multiline minRows={3} inputProps={{maxLength: 4000}}/>
      <FormControlLabel control={<Checkbox checked={config.useHistory} onChange={e => setConfig({...config, useHistory: e.target.checked})}/>} label="Usar meu histórico para escolher assuntos e evitar repetições"/>
      <Alert severity="info">As questões são autorais, geradas por IA. Para matérias jurídicas, consulte as <Button component={Link} to="/questoes" size="small" sx={{verticalAlign: 'baseline'}}>questões revisadas do acervo</Button>. Cada sessão usa uma geração da sua cota.</Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" disabled={busy || !config.concurso.trim() || !config.subject.trim() || !Number.isInteger(config.quantity) || config.quantity < 1 || config.quantity > 40}>{busy ? 'Preparando questões...' : 'Iniciar estudo'}</Button>
    </Stack>
  </Container>;
}

function formatRemaining(deadlineAt?: string) {
  if (!deadlineAt) return '';
  const remaining = Math.max(0, Math.ceil((Date.parse(deadlineAt) - Date.now()) / 1000));
  return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
}

export function IntelligentStudySession() {
  const {id = ''} = useParams();
  return <StudySessionView key={id} id={id}/>;
}

function StudySessionView({id}: {id: string}) {
  const [session, setSession] = useState<StudySession | null>(null);
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, StudyQuestion>>({});
  const [marks, setMarks] = useState<string[]>([]);
  const [clock, setClock] = useState('');
  const [busy, setBusy] = useState<'answer' | 'finish' | 'mark' | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const requestInFlight = useRef(false);
  const autoFinished = useRef(false);

  useEffect(() => {
    let active = true;
    void getStudy(id).then(data => {
      if (!active) return;
      setSession(data);
      setDrafts(data.selectedAnswers);
      setFeedback(data.feedback ?? {});
      setMarks(data.markedForReview);
      setClock(formatRemaining(data.deadlineAt));
      if (data.status === 'in_progress') {
        const next = data.questions.findIndex(item => data.selectedAnswers[item.id] === undefined);
        if (next >= 0) setIndex(next);
      }
    }).catch(e => {if (active) setError(message(e));});
    return () => {active = false;};
  }, [id, reload]);

  const completed = session?.status === 'completed';
  const deadlineAt = session?.deadlineAt;
  useEffect(() => {
    if (!deadlineAt || completed) return;
    const tick = () => setClock(formatRemaining(deadlineAt));
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineAt, completed]);

  const expired = session?.mode === 'exam' && clock === '00:00';
  const savedAnswers = session?.selectedAnswers;
  const pending = useMemo(() => Object.entries(drafts).filter(([questionId, value]) => savedAnswers?.[questionId] !== value), [drafts, savedAnswers]);

  const persistAnswer = useCallback(async (questionId: string, option: number) => {
    const result = await answerStudy(id, questionId, option);
    const confirmed = 'selectedAnswer' in result && typeof result.selectedAnswer === 'number' ? result.selectedAnswer : option;
    if ('correctAnswer' in result) setFeedback(current => ({...current, [questionId]: result}));
    setSession(current => current && {...current, selectedAnswers: {...current.selectedAnswers, [questionId]: confirmed}});
    setDrafts(current => ({...current, [questionId]: confirmed}));
  }, [id]);

  const submitAnswer = async (questionId: string, option: number) => {
    if (requestInFlight.current || expired || completed) return;
    requestInFlight.current = true;
    setDrafts(current => ({...current, [questionId]: option}));
    setBusy('answer');
    setError('');
    try {await persistAnswer(questionId, option);}
    catch (cause) {setError(`Resposta ainda não confirmada. ${message(cause)}`);}
    finally {requestInFlight.current = false; setBusy(null);}
  };

  const finish = useCallback(async () => {
    if (!session || completed || requestInFlight.current) return;
    requestInFlight.current = true;
    setConfirmFinish(false);
    setBusy('finish');
    setError('');
    try {
      if (!expired) {
        for (const [questionId, option] of pending) await persistAnswer(questionId, option);
      }
      const result = await finishStudy(id);
      setSession(result);
      setDrafts(result.selectedAnswers);
      setMarks(result.markedForReview);
    } catch (cause) {
      setError(`Entrega não confirmada. ${message(cause)}`);
    } finally {
      requestInFlight.current = false;
      setBusy(null);
    }
  }, [id, session, completed, expired, pending, persistAnswer]);

  useEffect(() => {
    if (!expired || completed || busy || pending.length || autoFinished.current) return;
    autoFinished.current = true;
    void finish();
  }, [expired, completed, busy, pending, finish]);

  const toggleMark = async (questionId: string) => {
    if (requestInFlight.current || expired) return;
    requestInFlight.current = true;
    setBusy('mark');
    setError('');
    try {setMarks((await markStudyQuestion(id, questionId)).marked);}
    catch (cause) {setError(message(cause));}
    finally {requestInFlight.current = false; setBusy(null);}
  };

  if (!session) {
    return <Container sx={{py: 4}}>{error ? <Alert severity="error" action={<Button color="inherit" onClick={() => {setError(''); setReload(value => value + 1);}}>Tentar novamente</Button>}>{error}</Alert> : 'Carregando sessão...'}</Container>;
  }
  const q = session.questions[index];
  if (!q) return <Container sx={{py: 4}}><Alert severity="error">Esta sessão não contém questões disponíveis.</Alert></Container>;

  const inExam = session.mode === 'exam';
  const selected = drafts[q.id];
  const answered = session.selectedAnswers[q.id] !== undefined;
  const awaitingSave = selected !== undefined && selected !== session.selectedAnswers[q.id];
  const correction = completed ? q : feedback[q.id];
  const progressive = !inExam && session.config.difficulty === 'progressive' && !completed;
  const nextAdaptive = nextProgressiveIndex(session.questions, new Set(Object.keys(session.selectedAnswers)), index, Boolean(feedback[q.id]?.isCorrect));
  const previousAnswered = session.questions.map((item, itemIndex) => ({item, itemIndex})).filter(({item, itemIndex}) => itemIndex < index && session.selectedAnswers[item.id] !== undefined).at(-1)?.itemIndex;
  const answeredCount = session.questions.filter(item => (expired ? session.selectedAnswers : drafts)[item.id] !== undefined).length;
  const title = inExam ? 'Entregar prova?' : 'Concluir estudo?';

  return <Container maxWidth="md" sx={{py: 4}}>
    <UnsavedAnswersDialog pending={!completed && pending.length > 0}/>
    <Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" alignItems={{sm: 'center'}} gap={1}>
      <Box><Typography variant="overline" color="primary">Concurseiro Inteligente · {inExam ? 'Prova' : 'Aprendizado'}</Typography><Typography variant="h4" component="h1">{session.config.concurso}</Typography></Box>
      {!completed && inExam && <Chip color={expired ? 'error' : 'secondary'} label={`Tempo restante: ${clock}`}/>}
    </Stack>
    <Typography color="text.secondary" sx={{my: 2}}>{session.config.subject} · Questão {index + 1} de {session.questions.length}</Typography>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
    {completed && <Alert severity="success" sx={{mb: 2}}>Sessão concluída: {session.score?.toFixed(1)}% de acertos.</Alert>}
    {!completed && expired && <Alert severity="warning" sx={{mb: 2}}>{pending.length ? 'O tempo terminou. A entrega contabiliza as respostas que o servidor recebeu no prazo. Confira antes de finalizar.' : 'O tempo terminou. A entrega considera as respostas salvas no prazo.'}</Alert>}
    <Card variant="outlined"><CardContent>
      <Typography variant="h6" component="h2" id="study-question" sx={{mb: 2}}>{q.question}</Typography>
      <Typography variant="body2" color="text.secondary">Assunto: {q.topic} · Questão autoral gerada por IA</Typography>
      <RadioGroup aria-labelledby="study-question" value={selected ?? ''} onChange={e => {
        const option = Number(e.target.value);
        if (inExam) void submitAnswer(q.id, option);
        else setDrafts(current => ({...current, [q.id]: option}));
      }}>
        {q.options.map((option, optionIndex) => <FormControlLabel key={optionIndex} value={optionIndex} control={<Radio/>} label={`${String.fromCharCode(65 + optionIndex)}. ${option}`} disabled={Boolean(busy) || completed || expired || (!inExam && answered)}/>)}
      </RadioGroup>
      {!completed && !inExam && !answered && <Button variant="contained" disabled={Boolean(busy) || selected === undefined} onClick={() => {if (selected !== undefined) void submitAnswer(q.id, selected);}}>Confirmar resposta</Button>}
      {!completed && inExam && <Typography role="status" variant="body2" color={awaitingSave ? 'warning.main' : 'text.secondary'} sx={{mt: 1}}>
        {busy === 'answer' ? 'Salvando resposta…' : awaitingSave ? 'Resposta aguardando confirmação de salvamento.' : answered ? 'Resposta salva.' : 'A seleção é salva automaticamente.'}
      </Typography>}
      {!completed && inExam && awaitingSave && !expired && busy !== 'answer' && <Button disabled={Boolean(busy)} onClick={() => void submitAnswer(q.id, selected)}>Tentar salvar resposta</Button>}
      {correction && <Alert severity={correction.isCorrect ? 'success' : 'info'} sx={{mt: 2}}>
        <Typography fontWeight={700}>{correction.isCorrect ? 'Resposta correta' : 'Resposta incorreta'}</Typography>
        <Typography>Sua resposta: {correction.selectedAnswer === null || correction.selectedAnswer === undefined ? 'Não respondida' : correction.options[correction.selectedAnswer]}</Typography>
        <Typography>Gabarito: {correction.options[correction.correctAnswer ?? 0]}</Typography>
        <Typography sx={{mt: 1}}>{correction.explanation}</Typography>
        {correction.theory && <Typography sx={{mt: 1}}><strong>Fundamentação teórica:</strong> {correction.theory}</Typography>}
        {correction.optionComments?.map((comment, optionIndex) => <Typography key={optionIndex} variant="body2" sx={{mt: 0.5}}><strong>{String.fromCharCode(65 + optionIndex)}:</strong> {comment}</Typography>)}
        {correction.memoryTip && <Typography sx={{mt: 1}}><strong>Dica:</strong> {correction.memoryTip}</Typography>}
        {correction.legalVerification && <Typography variant="caption">{correction.legalVerification}</Typography>}
      </Alert>}
    </CardContent></Card>
    <Stack direction="row" flexWrap="wrap" gap={1} sx={{mt: 2}}>
      <Button disabled={Boolean(busy) || (progressive ? previousAnswered === undefined : index === 0)} onClick={() => setIndex(progressive ? previousAnswered ?? index : index - 1)}>Anterior</Button>
      <Button disabled={Boolean(busy) || (progressive ? !answered || nextAdaptive === null : index >= session.questions.length - 1)} onClick={() => setIndex(progressive ? nextAdaptive ?? index : index + 1)}>Próxima</Button>
      {inExam && !completed && <Button disabled={Boolean(busy) || expired} onClick={() => void toggleMark(q.id)}>{marks.includes(q.id) ? 'Desmarcar revisão' : 'Marcar para revisão'}</Button>}
      <Button component={Link} to="/estudo-inteligente/gerar">Nova sessão</Button>
    </Stack>
    <Stack direction="row" flexWrap="wrap" gap={1} sx={{my: 2}}>
      {session.questions.map((item, questionIndex) => {
        const isSaved = session.selectedAnswers[item.id] !== undefined;
        const isPending = drafts[item.id] !== undefined && drafts[item.id] !== session.selectedAnswers[item.id];
        const status = isPending ? 'aguardando salvamento' : isSaved ? 'respondida' : 'em branco';
        const marked = marks.includes(item.id);
        return <Chip key={item.id} label={`${questionIndex + 1}${marked ? ' ★' : ''}`}
          aria-label={`Questão ${questionIndex + 1}, ${status}${marked ? ', marcada para revisão' : ''}`}
          onClick={progressive && !isSaved && questionIndex !== index ? undefined : () => setIndex(questionIndex)}
          disabled={Boolean(busy)}
          color={isPending ? 'warning' : index === questionIndex ? 'primary' : 'default'}
          variant={isSaved ? 'filled' : 'outlined'}/>;
      })}
    </Stack>
    {!completed && <Button variant="contained" color="secondary" disabled={Boolean(busy)} onClick={() => setConfirmFinish(true)}>{busy === 'finish' ? 'Entregando…' : inExam ? 'Finalizar prova' : 'Finalizar estudo'}</Button>}
    {completed && <Button component={Link} to="/dashboard" sx={{ml: 1}}>Ver dashboard</Button>}
    <Dialog open={confirmFinish} onClose={() => setConfirmFinish(false)} aria-labelledby="study-finish-title">
      <DialogTitle id="study-finish-title">{title}</DialogTitle>
      <DialogContent><DialogContentText>
        {answeredCount} de {session.questions.length} questões serão contabilizadas como respondidas.
        {pending.length > 0 && (expired ? ' As seleções sem confirmação no prazo poderão ficar em branco.' : ' As seleções pendentes serão salvas antes de entregar.')}
      </DialogContentText></DialogContent>
      <DialogActions><Button onClick={() => setConfirmFinish(false)}>Voltar</Button><Button variant="contained" disabled={Boolean(busy)} onClick={() => void finish()}>Entregar</Button></DialogActions>
    </Dialog>
  </Container>;
}
