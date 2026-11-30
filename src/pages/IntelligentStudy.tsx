import {useEffect, useRef, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Checkbox, Chip, Container, FormControl, FormControlLabel, InputLabel, MenuItem, Radio, RadioGroup, Select, Stack, TextField, Typography} from '@mui/material';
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
      {([{id: 'learning', title: 'Modo Aprendizado', detail: 'Responda uma questão por vez e veja a correção imediatamente.'}, {id: 'exam', title: 'Modo Prova', detail: 'Faça a prova com cronômetro e veja o gabarito ao entregar.'}] as const).map(item => <Card key={item.id} variant="outlined" onClick={() => setConfig({...config, mode: item.id})} sx={{flex: 1, cursor: 'pointer', borderColor: config.mode === item.id ? 'primary.main' : 'divider', borderWidth: 2}}><CardContent><Typography variant="h6">{item.title}</Typography><Typography color="text.secondary">{item.detail}</Typography></CardContent></Card>)}
    </Stack>
    <Stack gap={2} component="form" onSubmit={event => {event.preventDefault(); void start();}}>
      {field('concurso', 'Concurso', true)}{field('cargo', 'Cargo')}{field('banca', 'Banca organizadora')}{field('subject', 'Disciplina', true)}{field('topic', 'Assunto (opcional)')}
      <Stack direction={{xs: 'column', sm: 'row'}} gap={2}>
        <TextField type="number" label="Quantidade de questões" value={config.quantity} onChange={e => setConfig({...config, quantity: Number(e.target.value)})} inputProps={{min: 1, max: 40}} helperText="Sugestões: 5, 10, 20 ou 40. Escolha de 1 a 40." fullWidth required/>
        <FormControl fullWidth><InputLabel id="study-difficulty">Dificuldade</InputLabel><Select labelId="study-difficulty" label="Dificuldade" value={config.difficulty} onChange={e => setConfig({...config, difficulty: e.target.value as StudyConfig['difficulty']})}><MenuItem value="basic">Básico</MenuItem><MenuItem value="intermediate">Intermediário</MenuItem><MenuItem value="advanced">Avançado</MenuItem><MenuItem value="progressive">Progressivo</MenuItem></Select></FormControl>
      </Stack>
      <TextField label="Conteúdo do edital (opcional)" value={config.edital} onChange={e => setConfig({...config, edital: e.target.value})} multiline minRows={3} inputProps={{maxLength: 4000}}/>
      <FormControlLabel control={<Checkbox checked={config.useHistory} onChange={e => setConfig({...config, useHistory: e.target.checked})}/>} label="Usar meu histórico para escolher assuntos e evitar repetições"/>
      <Alert severity="info">As questões são autorais, geradas por IA. Confira informações jurídicas em fonte oficial. Cada sessão usa uma geração da sua cota.</Alert>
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
  const [session, setSession] = useState<StudySession | null>(null);
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, StudyQuestion>>({});
  const [marks, setMarks] = useState<string[]>([]);
  const [clock, setClock] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const autoFinished = useRef(false);
  useEffect(() => {autoFinished.current = false; setSession(null); setIndex(0); setDrafts({}); setFeedback({}); setMarks([]); setClock(''); setError(''); void getStudy(id).then(data => {setSession(data); setDrafts(data.selectedAnswers); setFeedback(data.feedback ?? {}); setMarks(data.markedForReview); if (data.mode === 'learning') {const next = data.questions.findIndex(item => data.selectedAnswers[item.id] === undefined); if (next >= 0) setIndex(next);}}).catch(e => setError(message(e)));}, [id]);
  useEffect(() => {if (!session?.deadlineAt || session.status === 'completed') return; const tick = () => setClock(formatRemaining(session.deadlineAt)); tick(); const timer = window.setInterval(tick, 1000); return () => window.clearInterval(timer);}, [session]);
  const submitAnswer = async (q: StudyQuestion) => {
    if (drafts[q.id] === undefined) return;
    setBusy(true); setError('');
    try {const result = await answerStudy(id, q.id, drafts[q.id]); if (session?.mode === 'learning' && 'correctAnswer' in result) setFeedback({...feedback, [q.id]: result}); setSession({...session!, selectedAnswers: {...session!.selectedAnswers, [q.id]: drafts[q.id]}});} catch (e) {setError(message(e));} finally {setBusy(false);}
  };
  const finish = async () => {setBusy(true); setError(''); try {setSession(await finishStudy(id));} catch (e) {setError(message(e));} finally {setBusy(false);}};
  const toggleMark = async (questionId: string) => {setBusy(true); setError(''); try {setMarks((await markStudyQuestion(id, questionId)).marked);} catch (e) {setError(message(e));} finally {setBusy(false);}};
  useEffect(() => {if (session?.mode === 'exam' && session.status === 'in_progress' && clock === '00:00' && !autoFinished.current) {autoFinished.current = true; void finish();}}, [clock, session]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!session) return <Container sx={{py: 4}}>{error ? <Alert severity="error">{error}</Alert> : 'Carregando sessão...'}</Container>;
  const q = session.questions[index];
  const completed = session.status === 'completed';
  const answered = session.mode === 'learning' ? Boolean(feedback[q.id]) : session.selectedAnswers[q.id] !== undefined;
  const correction = completed ? q : feedback[q.id];
  const progressive = session.mode === 'learning' && session.config.difficulty === 'progressive' && !completed;
  const nextAdaptive = nextProgressiveIndex(session.questions, new Set(Object.keys(session.selectedAnswers)), index, Boolean(feedback[q.id]?.isCorrect));
  const previousAnswered = session.questions.map((item, itemIndex) => ({item, itemIndex})).filter(({item, itemIndex}) => itemIndex < index && session.selectedAnswers[item.id] !== undefined).at(-1)?.itemIndex;
  return <Container maxWidth="md" sx={{py: 4}}>
    <Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" alignItems={{sm: 'center'}} gap={1}><Box><Typography variant="overline" color="primary">Concurseiro Inteligente · {session.mode === 'learning' ? 'Aprendizado' : 'Prova'}</Typography><Typography variant="h4" component="h1">{session.config.concurso}</Typography></Box>{!completed && session.mode === 'exam' && <Chip color={clock === '00:00' ? 'error' : 'secondary'} label={`Tempo restante: ${clock}`}/>}</Stack>
    <Typography color="text.secondary" sx={{my: 2}}>{session.config.subject} · Questão {index + 1} de {session.questions.length}</Typography>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
    {completed && <Alert severity="success" sx={{mb: 2}}>Sessão concluída: {session.score?.toFixed(1)}% de acertos.</Alert>}
    <Card variant="outlined"><CardContent><Typography variant="h6" component="h2" sx={{mb: 2}}>{q.question}</Typography><Typography variant="body2" color="text.secondary">Assunto: {q.topic} · Questão autoral gerada por IA</Typography><RadioGroup value={drafts[q.id] ?? ''} onChange={e => setDrafts({...drafts, [q.id]: Number(e.target.value)})}>{q.options.map((option, optionIndex) => <FormControlLabel key={optionIndex} value={optionIndex} control={<Radio/>} label={`${String.fromCharCode(65 + optionIndex)}. ${option}`} disabled={completed || (session.mode === 'learning' && answered)}/>)}</RadioGroup>
      {!completed && session.mode === 'learning' && !answered && <Button variant="contained" disabled={busy || drafts[q.id] === undefined} onClick={() => void submitAnswer(q)}>Confirmar resposta</Button>}
      {!completed && session.mode === 'exam' && <Button variant="outlined" disabled={busy || drafts[q.id] === undefined || clock === '00:00'} onClick={() => void submitAnswer(q)}>{answered ? 'Atualizar resposta' : 'Salvar resposta'}</Button>}
      {correction && <Alert severity={correction.isCorrect ? 'success' : 'info'} sx={{mt: 2}}><Typography fontWeight={700}>{correction.isCorrect ? 'Resposta correta' : 'Resposta incorreta'}</Typography><Typography>Sua resposta: {correction.selectedAnswer === null || correction.selectedAnswer === undefined ? 'Não respondida' : correction.options[correction.selectedAnswer]}</Typography><Typography>Gabarito: {correction.options[correction.correctAnswer ?? 0]}</Typography><Typography sx={{mt: 1}}>{correction.explanation}</Typography>{correction.theory && <Typography sx={{mt: 1}}><strong>Fundamentação teórica:</strong> {correction.theory}</Typography>}{correction.optionComments?.map((comment, optionIndex) => <Typography key={optionIndex} variant="body2" sx={{mt: 0.5}}><strong>{String.fromCharCode(65 + optionIndex)}:</strong> {comment}</Typography>)}{correction.memoryTip && <Typography sx={{mt: 1}}><strong>Dica:</strong> {correction.memoryTip}</Typography>}{correction.legalVerification && <Typography variant="caption">{correction.legalVerification}</Typography>}</Alert>}
    </CardContent></Card>
    <Stack direction="row" flexWrap="wrap" gap={1} sx={{mt: 2}}><Button disabled={progressive ? previousAnswered === undefined : index === 0} onClick={() => setIndex(progressive ? previousAnswered ?? index : index - 1)}>Anterior</Button><Button disabled={progressive ? !answered || nextAdaptive === null : index >= session.questions.length - 1} onClick={() => setIndex(progressive ? nextAdaptive ?? index : index + 1)}>Próxima</Button>{session.mode === 'exam' && !completed && <Button disabled={busy} onClick={() => void toggleMark(q.id)}>{marks.includes(q.id) ? 'Desmarcar revisão' : 'Marcar para revisão'}</Button>}<Button component={Link} to="/estudo-inteligente/gerar">Nova sessão</Button></Stack>
    <Stack direction="row" flexWrap="wrap" gap={1} sx={{my: 2}}>{session.questions.map((item, questionIndex) => <Chip key={item.id} label={`${questionIndex + 1}${marks.includes(item.id) ? ' ★' : ''}`} onClick={progressive && session.selectedAnswers[item.id] === undefined && questionIndex !== index ? undefined : () => setIndex(questionIndex)} color={index === questionIndex ? 'primary' : 'default'} variant={answered && index === questionIndex ? 'filled' : 'outlined'}/>)}</Stack>
    {!completed && <Button variant="contained" color="secondary" disabled={busy} onClick={() => void finish()}>Finalizar {session.mode === 'exam' ? 'prova' : 'estudo'}</Button>}
    {completed && <Button component={Link} to="/dashboard" sx={{ml: 1}}>Ver dashboard</Button>}
  </Container>;
}
