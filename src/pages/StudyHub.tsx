import {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate, useSearchParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Chip, Container, Grid, MenuItem, Skeleton, Stack, TextField, Typography} from '@mui/material';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import PsychologyOutlinedIcon from '@mui/icons-material/PsychologyOutlined';
import {countQuestions, getQuestionFacets, listAttempts, listPapers, listQuestions, startFilteredAttempt} from '../services/catalogService';
import type {BankAttemptSummary, BankQuestion, CatalogFilters, Paper, QuestionFacets} from '../types/catalog';

const emptyFacets: QuestionFacets = {bancas: [], materias: [], assuntos: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
const filterFields: Array<{key: keyof CatalogFilters; label: string; facet: keyof QuestionFacets}> = [
  {key: 'subject', label: 'Matéria', facet: 'materias'},
  {key: 'banca', label: 'Banca', facet: 'bancas'},
  {key: 'cargo', label: 'Cargo', facet: 'cargos'},
  {key: 'year', label: 'Ano', facet: 'anos'},
  {key: 'topic', label: 'Assunto', facet: 'assuntos'},
  {key: 'orgao', label: 'Órgão', facet: 'orgaos'},
];

function initialFilters(params: URLSearchParams): CatalogFilters {
  const next: CatalogFilters = {};
  for (const {key} of filterFields) {
    const value = params.get(key);
    if (value) Object.assign(next, {[key]: key === 'year' ? Number(value) : value});
  }
  return next;
}

export function StudyHub() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<CatalogFilters>(() => initialFilters(params));
  const [facets, setFacets] = useState<QuestionFacets>(emptyFacets);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [attempts, setAttempts] = useState<BankAttemptSummary[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(10);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const query = useMemo(() => JSON.stringify(filters), [filters]);

  useEffect(() => {
    void Promise.all([getQuestionFacets(), listPapers(), listAttempts()]).then(([options, published, history]) => {
      setFacets(options);
      setPapers(published.items);
      setAttempts(history.items);
    }).catch(() => setError('Algumas opções do acervo não puderam ser carregadas. Tente atualizar a página.'));
  }, []);

  useEffect(() => {
    const selected = JSON.parse(query) as CatalogFilters;
    let active = true;
    const timer = window.setTimeout(() => {
      void Promise.all([countQuestions(selected), listQuestions(selected)]).then(([total, page]) => {
        if (!active) return;
        setCount(total.count);
        setQuestions(page.items.slice(0, 3));
        setError('');
      }).catch(() => {if (active) setError('Não foi possível consultar as questões. Tente novamente.');}).finally(() => {if (active) setLoading(false);});
    }, 180);
    return () => {active = false; window.clearTimeout(timer);};
  }, [query]);

  const choose = (key: keyof CatalogFilters, value: string) => {
    const next = {...filters, [key]: key === 'year' && value ? Number(value) : value || undefined};
    setLoading(true);
    setFilters(next);
    setParams(Object.fromEntries(Object.entries(next).filter(([, item]) => item !== undefined && item !== '').map(([name, item]) => [name, String(item)])), {replace: true});
  };
  const clear = () => {setLoading(true); setFilters({}); setParams({}, {replace: true});};
  const questionUrl = `/questoes${params.size ? `?${params}` : ''}`;
  const start = async () => {
    if (!count || starting) return;
    setStarting(true); setError('');
    try {
      const attempt = await startFilteredAttempt(filters, Math.min(quantity, count));
      void navigate(`/treinos/${attempt.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar o treino.');
      setStarting(false);
    }
  };

  return <Box sx={{bgcolor: '#f4f8f8', minHeight: 'calc(100vh - 76px)', pb: 10}}>
    <Box sx={{bgcolor: '#153747', color: 'white', py: {xs: 5, md: 7}, backgroundImage: 'radial-gradient(circle at 85% 15%, #1e806755 0, transparent 40%)'}}>
      <Container maxWidth="xl"><Typography variant="overline" sx={{color: '#a8ddcf', fontWeight: 800, letterSpacing: '.12em'}}>SEU ESPAÇO DE ESTUDO</Typography><Typography component="h1" sx={{fontSize: {xs: '2.25rem', md: '3.5rem'}, fontWeight: 850, letterSpacing: '-.045em', lineHeight: 1.1, mt: 1}}>Encontre o que estudar. Comece a praticar.</Typography><Typography sx={{color: '#d7e5e9', maxWidth: 720, mt: 2, fontSize: '1.05rem'}}>Escolha entre as questões publicadas, veja as provas de origem e use a IA quando precisar de orientação ou exercícios adicionais.</Typography></Container>
    </Box>
    <Container maxWidth="xl" sx={{mt: {xs: -2, md: -3}, position: 'relative'}}>
      <Card variant="outlined" sx={{borderColor: '#c8d9d9', boxShadow: '0 18px 48px #12324314'}}><CardContent sx={{p: {xs: 2.5, md: 3.5}}}>
        <Stack direction={{xs: 'column', md: 'row'}} justifyContent="space-between" alignItems={{md: 'end'}} gap={2} sx={{mb: 3}}><Box><Stack direction="row" alignItems="center" gap={1}><FactCheckOutlinedIcon color="primary"/><Typography component="h2" variant="h5" fontWeight={800}>Questões de provas reais</Typography></Stack><Typography color="text.secondary" sx={{mt: 1}}>Selecione os filtros disponíveis no acervo. O resultado muda a cada escolha.</Typography></Box><Chip label={loading ? 'Consultando acervo…' : `${count ?? 0} ${count === 1 ? 'questão disponível' : 'questões disponíveis'}`} color={count ? 'primary' : 'default'} sx={{fontWeight: 800, px: 1}}/></Stack>
        <Grid container spacing={2}>{filterFields.map(({key, label, facet}) => <Grid key={key} size={{xs: 12, sm: 6, md: 4, lg: 2}}><TextField select label={label} size="small" value={String(filters[key] ?? '')} onChange={event => choose(key, event.target.value)} fullWidth><MenuItem value="">Todos</MenuItem>{facets[facet].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></Grid>)}</Grid>
        <Stack direction={{xs: 'column', sm: 'row'}} alignItems={{sm: 'center'}} gap={1.5} sx={{mt: 3}}><Button component={Link} to={questionUrl} variant="outlined" disabled={loading || !count}>Ver questões encontradas</Button><TextField label="Questões no treino" size="small" type="number" value={quantity} onChange={event => setQuantity(Math.max(1, Math.min(50, Number(event.target.value) || 1)))} slotProps={{htmlInput: {min: 1, max: 50}}} sx={{width: {xs: '100%', sm: 165}}}/><Button variant="contained" disabled={loading || !count || starting} onClick={() => void start()}>{starting ? 'Preparando treino…' : 'Começar treino'}</Button><Button onClick={clear} disabled={loading || Object.values(filters).every(value => !value)}>Limpar filtros</Button></Stack>
        {!loading && count === 0 && <Alert severity="info" sx={{mt: 2}}>Ainda não há questões publicadas para esta combinação. Remova um filtro ou consulte as provas disponíveis.</Alert>}
        {error && <Alert severity="error" sx={{mt: 2}}>{error}</Alert>}
      </CardContent></Card>
      <Grid container spacing={3} sx={{mt: 1}}><Grid size={{xs: 12, lg: 8}}><Stack gap={2}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={2}><Typography component="h2" variant="h5" fontWeight={800}>Uma amostra do acervo</Typography><Button component={Link} to={questionUrl}>Explorar todas</Button></Stack>
        {loading && [1, 2].map(item => <Skeleton key={item} variant="rounded" height={132}/>)}
        {!loading && questions.map(question => <Card key={question.id} variant="outlined"><CardContent sx={{p: 2.5}}><Stack direction="row" flexWrap="wrap" gap={1} sx={{mb: 1}}><Chip size="small" label={question.subject || 'Matéria não informada'} color="primary"/><Chip size="small" variant="outlined" label={[question.banca, question.year].filter(Boolean).join(' · ')}/></Stack><Typography fontWeight={700} sx={{display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>{question.text}</Typography><Button component={Link} to={`/questoes/${question.id}`} sx={{px: 0, mt: 1}}>Resolver esta questão</Button></CardContent></Card>)}
        {!loading && count === 0 && <Card variant="outlined"><CardContent><Typography color="text.secondary">Amostra disponível assim que houver questões publicadas para os filtros escolhidos.</Typography></CardContent></Card>}
      </Stack></Grid><Grid size={{xs: 12, lg: 4}}><Stack gap={2}>
        <Card variant="outlined"><CardContent sx={{p: 3}}><Stack direction="row" gap={1} alignItems="center"><AutoStoriesOutlinedIcon color="primary"/><Typography component="h2" variant="h6" fontWeight={800}>Provas publicadas</Typography></Stack><Typography color="text.secondary" sx={{mt: 1, mb: 2}}>Consulte o PDF, a banca, o cargo e as questões vinculadas.</Typography>{papers.slice(0, 3).map(paper => <Box key={paper.id} sx={{borderTop: '1px solid #e1ebeb', py: 1.5}}><Typography fontWeight={700}>{paper.title} ({paper.year})</Typography><Typography variant="body2" color="text.secondary">{paper.banca} · {paper.cargo}</Typography><Button component={Link} to={`/provas/${paper.id}`} sx={{px: 0}}>Abrir prova</Button></Box>)}{papers.length === 0 && <Typography variant="body2" color="text.secondary">Nenhuma prova publicada ainda.</Typography>}<Button component={Link} to="/provas" variant="outlined" fullWidth sx={{mt: 1}}>Ver catálogo de provas</Button></CardContent></Card>
        <Card variant="outlined"><CardContent sx={{p: 3}}><Stack direction="row" gap={1} alignItems="center"><PsychologyOutlinedIcon color="primary"/><Typography component="h2" variant="h6" fontWeight={800}>Assistente com IA</Typography></Stack><Typography color="text.secondary" sx={{mt: 1}}>Peça dicas nas questões reais ou crie uma sessão separada de exercícios autorais sobre um assunto específico.</Typography><Button component={Link} to={`/estudo-inteligente/gerar${filters.subject ? `?subject=${encodeURIComponent(filters.subject)}` : ''}`} variant="outlined" fullWidth sx={{mt: 2}}>Criar exercícios com IA</Button></CardContent></Card>
        <Card variant="outlined"><CardContent sx={{p: 3}}><Typography component="h2" variant="h6" fontWeight={800}>Simulados</Typography><Typography color="text.secondary" sx={{mt: 1}}>Treine em formato de prova e acompanhe seu resultado.</Typography><Button component={Link} to="/criar-simulado" variant="outlined" fullWidth sx={{mt: 2}}>Montar simulado</Button></CardContent></Card>
        {attempts.length > 0 && <Card variant="outlined"><CardContent sx={{p: 3}}><Typography component="h2" variant="h6" fontWeight={800}>Continuar estudando</Typography>{attempts.slice(0, 2).map(attempt => <Button key={attempt.id} component={Link} to={`/treinos/${attempt.id}`} fullWidth sx={{mt: 1, justifyContent: 'flex-start'}}>{attempt.status === 'completed' ? 'Revisar treino' : 'Retomar treino'} · {attempt.questionIds.length} questões</Button>)}<Button component={Link} to="/treinos" sx={{px: 0, mt: 1}}>Ver meu histórico</Button></CardContent></Card>}
      </Stack></Grid></Grid>
    </Container>
  </Box>;
}
