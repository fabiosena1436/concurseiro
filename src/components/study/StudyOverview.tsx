import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Grid, Stack, Typography} from '@mui/material';
import {getStudyOverview} from '../../services/studyService';
import type {StudyOverview as Overview} from '../../types/study';

export function StudyOverview() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {void getStudyOverview().then(setOverview).catch(() => setError('Não foi possível carregar o estudo inteligente.'));}, []);
  const profiles = overview?.profiles ?? [];
  const total = overview?.stats.totalAnswered ?? 0;
  const correct = overview?.stats.totalCorrect ?? 0;
  const weakest = [...profiles].filter(profile => profile.masteryLevel !== 'consolidated').sort((a, b) => (a.recentAccuracy ?? a.accuracy) - (b.recentAccuracy ?? b.accuracy))[0];
  const active = overview?.attempts.find(item => item.status === 'in_progress');
  const recent = overview?.attempts.filter(item => item.status === 'completed').slice(0, 5) ?? [];
  const bySubject = Object.values(profiles.reduce<Record<string, {id: string; name: string; total: number; correct: number}>>((result, item) => {
    const key = `${item.concurso}|${item.subject}`;
    const current = result[key] ?? {id: key, name: item.subject, total: 0, correct: 0};
    current.total += item.totalAttempts;
    current.correct += item.correctAnswers;
    result[key] = current;
    return result;
  }, {})).sort((a, b) => b.total - a.total).slice(0, 5);
  const weekly = [...(overview?.attempts ?? [])].filter(item => item.status === 'completed' && item.completedAt).slice(0, 28).reverse();
  const reviewLink = weakest ? `/estudo-inteligente/gerar?${new URLSearchParams({concurso: weakest.concurso, subject: weakest.subject, topic: weakest.topic}).toString()}` : '/estudo-inteligente/gerar';
  return <Box sx={{mb: 4}}>
    <Typography variant="h5" component="h2" gutterBottom>Concurseiro Inteligente</Typography>
    {error && <Alert severity="warning" sx={{mb: 2}}>{error}</Alert>}
    <Grid container spacing={2} sx={{mb: 2}}>
      <Grid size={{xs: 12, sm: 4}}><Card><CardContent><Typography color="text.secondary">Questões respondidas</Typography><Typography variant="h4">{total}</Typography></CardContent></Card></Grid>
      <Grid size={{xs: 12, sm: 4}}><Card><CardContent><Typography color="text.secondary">Aproveitamento</Typography><Typography variant="h4">{total ? `${Math.round(correct / total * 100)}%` : '—'}</Typography></CardContent></Card></Grid>
      <Grid size={{xs: 12, sm: 4}}><Card><CardContent><Typography color="text.secondary">Sessões concluídas</Typography><Typography variant="h4">{overview?.stats.sessionsCompleted ?? 0}</Typography></CardContent></Card></Grid>
    </Grid>
    <Card variant="outlined"><CardContent><Typography variant="h6" component="h3">O que estudar agora?</Typography>{weakest ? <Typography sx={{my: 1}}>Recomendamos revisar {weakest.topic}, em {weakest.subject} ({weakest.concurso}). Aproveitamento recente: {(weakest.recentAccuracy ?? weakest.accuracy).toFixed(0)}% em {weakest.totalAttempts} respostas totais.</Typography> : <Typography sx={{my: 1}}>Comece uma sessão para receber orientações por assunto.</Typography>}<Stack direction="row" flexWrap="wrap" gap={1}><Button component={Link} to={reviewLink} variant="contained">{weakest ? 'Revisar este assunto' : 'Começar sessão'}</Button>{active && <Button component={Link} to={`/estudo-inteligente/sessao/${active.id}`}>Retomar sessão</Button>}</Stack></CardContent></Card>
    {total > 0 && <Grid container spacing={2} sx={{mt: 0.5}}><Grid size={{xs: 12, md: 6}}><Card variant="outlined" sx={{height: '100%'}}><CardContent><Typography variant="h6" component="h3">Aproveitamento por disciplina</Typography><Stack gap={1.5} sx={{mt: 2}}>{bySubject.map(item => {const accuracy = Math.round(item.correct / item.total * 100); return <Box key={item.id}><Stack direction="row" justifyContent="space-between"><Typography variant="body2">{item.name}</Typography><Typography variant="body2" fontWeight={700}>{accuracy}%</Typography></Stack><Box role="img" aria-label={`${item.name}: ${accuracy} por cento de acertos`} sx={{height: 8, bgcolor: 'primary.light', borderRadius: 4}}><Box sx={{height: 8, width: `${accuracy}%`, bgcolor: 'primary.main', borderRadius: 4}}/></Box></Box>;})}</Stack></CardContent></Card></Grid><Grid size={{xs: 12, md: 6}}><Card variant="outlined" sx={{height: '100%'}}><CardContent><Typography variant="h6" component="h3">Evolução recente</Typography><Typography variant="body2" color="text.secondary">Últimas {weekly.length} sessões concluídas</Typography><Stack direction="row" alignItems="end" gap={0.5} sx={{height: 130, mt: 2}}>{weekly.map(item => <Box key={item.id} role="img" aria-label={`${item.subject}: ${item.score ?? 0} por cento`} sx={{flex: 1, minWidth: 4, height: `${Math.max(item.score ?? 0, 4)}%`, bgcolor: 'primary.main', borderRadius: '4px 4px 0 0'}}/>)}</Stack></CardContent></Card></Grid></Grid>}
    {recent.length > 0 && <Card variant="outlined" sx={{mt: 2}}><CardContent><Typography variant="h6" component="h3" gutterBottom>Sessões recentes</Typography><Stack gap={1}>{recent.map(item => <Stack key={item.id} direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" alignItems={{sm: 'center'}} gap={1}><Typography>{item.mode === 'learning' ? 'Aprendizado' : 'Prova'} · {item.subject} · {item.score?.toFixed(1)}%</Typography><Button component={Link} to={`/estudo-inteligente/sessao/${item.id}`}>Revisar</Button></Stack>)}</Stack></CardContent></Card>}
  </Box>;
}
