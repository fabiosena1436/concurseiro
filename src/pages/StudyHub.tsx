import {useEffect, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Container, Stack, Typography} from '@mui/material';
import {listAttempts} from '../services/catalogService';
import {getStudyOverview} from '../services/studyService';
import type {BankAttemptSummary} from '../types/catalog';
import type {StudyOverview} from '../types/study';

function linkWithFilters(path: string, current: URLSearchParams, fields: string[]) {
  const params = new URLSearchParams();
  for (const field of fields) {
    const value = current.get(field)?.trim();
    if (value) params.set(field, value);
  }
  return params.size ? `${path}?${params}` : path;
}

export function StudyHub() {
  const [params] = useSearchParams();
  const [bankHistory, setBankHistory] = useState<BankAttemptSummary[] | null>(null);
  const [aiHistory, setAiHistory] = useState<StudyOverview['attempts'] | null>(null);
  const [bankError, setBankError] = useState(false);
  const [aiError, setAiError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void listAttempts().then(result => {
      if (active) setBankHistory(result.items);
    }).catch(() => {if (active) setBankError(true);});
    void getStudyOverview().then(result => {
      if (active) setAiHistory(result.attempts);
    }).catch(() => {if (active) setAiError(true);});
    return () => {active = false;};
  }, [retry]);

  const bankActive = bankHistory?.find(attempt => attempt.status === 'in_progress');
  const bankRecent = bankHistory?.find(attempt => attempt.status === 'completed');
  const aiActive = aiHistory?.find(attempt => attempt.status === 'in_progress');
  const aiRecent = aiHistory?.find(attempt => attempt.status === 'completed');
  const questionsUrl = linkWithFilters('/questoes', params, ['subject', 'topic', 'banca', 'cargo', 'year', 'orgao', 'tipo', 'escolaridade', 'paperId', 'search']);
  const aiUrl = linkWithFilters('/estudo-inteligente/gerar', params, ['concurso', 'subject', 'topic']);

  return <Container maxWidth="md" sx={{py: {xs: 4, md: 6}}}>
    <Typography component="h1" variant="h4" sx={{mb: 1}}>Meu estudo</Typography>
    <Typography color="text.secondary" sx={{mb: 3}}>Retome uma atividade ou escolha o próximo conteúdo para praticar.</Typography>
    <Stack gap={2}>
      <Card variant="outlined"><CardContent><Stack gap={1.5}>
        <Typography component="h2" variant="h6">Questões de provas revisadas</Typography>
        {!bankHistory && !bankError && <Typography role="status" color="text.secondary">Carregando treinos…</Typography>}
        {bankError && <Alert severity="warning">Não foi possível carregar o histórico do acervo.</Alert>}
        {bankActive && <Typography>Treino em andamento com {bankActive.questionIds.length} {bankActive.questionIds.length === 1 ? 'questão' : 'questões'}.</Typography>}
        {!bankActive && bankHistory?.length === 0 && <Typography color="text.secondary">Você ainda não iniciou um treino do acervo.</Typography>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          {bankActive && <Button component={Link} to={`/treinos/${bankActive.id}`} variant="contained">Retomar treino</Button>}
          <Button component={Link} to={questionsUrl} variant={bankActive ? 'outlined' : 'contained'}>Encontrar questões</Button>
          {!bankActive && bankRecent && <Button component={Link} to={`/treinos/${bankRecent.id}`}>Revisar último treino</Button>}
          <Button component={Link} to="/treinos">Histórico de treinos</Button>
        </Stack>
      </Stack></CardContent></Card>
      <Card variant="outlined"><CardContent><Stack gap={1.5}>
        <Typography component="h2" variant="h6">Exercícios com IA</Typography>
        <Typography color="text.secondary">Crie uma sessão autoral em Modo Aprendizado ou Modo Prova.</Typography>
        {!aiHistory && !aiError && <Typography role="status" color="text.secondary">Carregando sessões…</Typography>}
        {aiError && <Alert severity="warning">Não foi possível carregar as sessões de IA.</Alert>}
        {aiActive && <Typography>Sessão em andamento · {aiActive.subject} · {aiActive.concurso}</Typography>}
        <Stack direction="row" gap={1} flexWrap="wrap">
          {aiActive && <Button component={Link} to={`/estudo-inteligente/sessao/${aiActive.id}`} variant="contained">Retomar sessão</Button>}
          <Button component={Link} to={aiUrl} variant="outlined">Criar exercícios</Button>
          {!aiActive && aiRecent && <Button component={Link} to={`/estudo-inteligente/sessao/${aiRecent.id}`}>Revisar última sessão</Button>}
        </Stack>
      </Stack></CardContent></Card>
      {(bankError || aiError) && <Box><Button onClick={() => {setBankError(false); setAiError(false); setRetry(value => value + 1);}}>Atualizar atividades</Button></Box>}
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button component={Link} to="/provas">Consultar catálogo de provas</Button>
        <Button component={Link} to="/dashboard">Ver desempenho e simulados</Button>
      </Stack>
    </Stack>
  </Container>;
}
