import {useEffect, useState} from 'react';
import {Link, useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, Chip, Container, Divider, MenuItem, Skeleton, Stack, TextField, Typography} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import {countQuestions, getQuestionFacets, listQuestions, startFilteredAttempt} from '../services/catalogService';
import {useAuth} from '../hooks/useAuth';
import type {BankQuestion, CatalogFilters, QuestionFacets} from '../types/catalog';
import {optionText, originalStatement} from '../utils/questionDisplay';

const emptyFacets: QuestionFacets = {bancas: [], materias: [], assuntos: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
const filterFields: Array<{key: keyof CatalogFilters; label: string; facet?: keyof QuestionFacets}> = [
  {key: 'subject', label: 'Matéria', facet: 'materias'},
  {key: 'banca', label: 'Banca', facet: 'bancas'},
  {key: 'topic', label: 'Assunto', facet: 'assuntos'},
  {key: 'orgao', label: 'Órgão', facet: 'orgaos'},
  {key: 'cargo', label: 'Cargo', facet: 'cargos'},
  {key: 'year', label: 'Ano', facet: 'anos'},
  {key: 'escolaridade', label: 'Escolaridade', facet: 'escolaridades'},
  {key: 'tipo', label: 'Tipo de concurso', facet: 'tipos'},
];

function filtersFromParams(params: URLSearchParams): CatalogFilters {
  const filters: CatalogFilters = {};
  for (const field of [...filterFields, {key: 'paperId' as const}, {key: 'search' as const}]) {
    const value = params.get(field.key);
    if (value) Object.assign(filters, {[field.key]: field.key === 'year' ? Number(value) : value});
  }
  return filters;
}

export function QuestionCatalog() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<CatalogFilters>(() => filtersFromParams(params));
  const [applied, setApplied] = useState<CatalogFilters>(() => filtersFromParams(params));
  const [facets, setFacets] = useState<QuestionFacets>(emptyFacets);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [count, setCount] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(10);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const {user} = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const search = async (selected: CatalogFilters, next?: string) => {
    setLoading(true); setError('');
    try {
      if (next) {
        const page = await listQuestions(selected, next);
        setQuestions(previous => [...previous, ...page.items]);
        setCursor(page.nextCursor);
      } else {
        const [page, total] = await Promise.all([listQuestions(selected), countQuestions(selected)]);
        setQuestions(page.items);
        setCursor(page.nextCursor);
        setCount(total.count);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível consultar as questões.');
    } finally {setLoading(false);}
  };

  useEffect(() => {
    void getQuestionFacets().then(setFacets).catch(() => setFacets(emptyFacets));
    void search(filtersFromParams(params));
    // A primeira busca usa os parâmetros compartilháveis da URL.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = () => {
    const next = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value !== undefined && value !== null)) as CatalogFilters;
    setApplied(next);
    setParams(Object.fromEntries(Object.entries(next).map(([key, value]) => [key, String(value)])));
    void search(next);
  };
  const clear = () => {setFilters({}); setApplied({}); setParams({}); void search({});};
  const start = async () => {
    if (!user) {void navigate('/login', {state: {returnTo: `${location.pathname}${location.search}${location.hash}`}}); return;}
    setStarting(true); setError('');
    try {const result = await startFilteredAttempt(applied, Math.min(quantity, count)); void navigate(`/treinos/${result.id}`);}
    catch (cause) {setError(cause instanceof Error ? cause.message : 'Não foi possível iniciar o treino.'); setStarting(false);}
  };

  const filterSelect = (key: keyof CatalogFilters, label: string, facet: keyof QuestionFacets) => {
    const selected = String(filters[key] ?? '');
    const options = facets[facet].includes(selected) || !selected ? facets[facet] : [selected, ...facets[facet]];
    return <TextField key={key} select label={label} size="small" value={selected} onChange={event => setFilters(current => ({...current, [key]: key === 'year' && event.target.value ? Number(event.target.value) : event.target.value}))} fullWidth>
      <MenuItem value="">Todos</MenuItem>{options.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
    </TextField>;
  };

  return <Container maxWidth="xl" sx={{py: {xs: 3, md: 5}, pb: 9}}>
    <Box sx={{mb: 4}}><Typography variant="overline" sx={{color: 'primary.main', fontWeight: 800, letterSpacing: '.12em'}}>PRÁTICA DIRECIONADA</Typography><Typography component="h1" variant="h3" sx={{fontWeight: 800, letterSpacing: '-.04em', mt: 0.5}}>Banco de questões</Typography><Typography color="text.secondary" sx={{mt: 1, maxWidth: 700}}>Escolha o conteúdo que cai na sua prova. Combine os filtros, veja o total disponível e comece a resolver.</Typography></Box>
    <Stack direction={{xs: 'column', lg: 'row'}} spacing={3} alignItems="flex-start">
      <Card component="aside" variant="outlined" sx={{width: {xs: '100%', lg: 308}, flexShrink: 0, borderColor: 'divider', position: {lg: 'sticky'}, top: 24}}><CardContent sx={{p: 2.5}}>
        <Stack direction="row" alignItems="center" gap={1} sx={{mb: 2}}><FilterAltOutlinedIcon color="primary"/><Typography variant="h6" fontWeight={800}>Filtrar questões</Typography></Stack>
        <Stack gap={2}>{filterSelect('subject', 'Matéria', 'materias')}{filterSelect('banca', 'Banca', 'bancas')}{filterSelect('topic', 'Assunto', 'assuntos')}</Stack>
        <Accordion disableGutters elevation={0} sx={{mt: 1, '&:before': {display: 'none'}}}><AccordionSummary expandIcon={<ExpandMoreIcon/>} sx={{px: 0}}><Typography fontWeight={700}>Mais filtros</Typography></AccordionSummary><AccordionDetails sx={{px: 0, pt: 0}}><Stack gap={2}>{filterFields.slice(3).map(field => filterSelect(field.key, field.label, field.facet!))}<TextField label="Palavra do enunciado" size="small" value={filters.search ?? ''} onChange={event => setFilters(current => ({...current, search: event.target.value}))} fullWidth/></Stack></AccordionDetails></Accordion>
        {filters.paperId && <Chip label="Prova selecionada" onDelete={() => setFilters(current => ({...current, paperId: undefined}))} sx={{my: 1}}/>}
        <Stack direction="row" gap={1} sx={{mt: 2}}><Button variant="contained" onClick={apply} disabled={loading} fullWidth>Aplicar filtros</Button><Button onClick={clear} disabled={loading}>Limpar</Button></Stack>
      </CardContent></Card>
      <Box sx={{flex: 1, minWidth: 0, width: '100%'}}>
        <Card variant="outlined" sx={{mb: 2, borderColor: 'divider'}}><CardContent sx={{p: 2.5}}><Stack direction={{xs: 'column', sm: 'row'}} alignItems={{sm: 'center'}} justifyContent="space-between" gap={2}><Box><Typography variant="h5" fontWeight={800}>{loading ? 'Buscando questões...' : `${count} ${count === 1 ? 'questão encontrada' : 'questões encontradas'}`}</Typography><Typography color="text.secondary" variant="body2">Somente questões publicadas e revisadas aparecem aqui.</Typography></Box><Stack direction="row" gap={1} alignItems="center"><TextField label="No treino" type="number" size="small" value={quantity} onChange={event => setQuantity(Math.max(1, Math.min(50, Number(event.target.value) || 1)))} slotProps={{htmlInput: {min: 1, max: 50}}} sx={{width: 112}}/><Button variant="contained" disabled={loading || starting || count === 0} onClick={() => void start()}>{starting ? 'Preparando...' : 'Iniciar treino'}</Button></Stack></Stack></CardContent></Card>
        {Object.entries(applied).filter(([key, value]) => key !== 'paperId' && value).length > 0 && <Stack direction="row" flexWrap="wrap" gap={1} sx={{mb: 2}}>{Object.entries(applied).filter(([key, value]) => key !== 'paperId' && value).map(([key, value]) => <Chip key={key} variant="outlined" label={`${filterFields.find(field => field.key === key)?.label ?? 'Busca'}: ${value}`} onDelete={() => {const next = {...filters, [key]: undefined}; setFilters(next); const active = {...applied, [key]: undefined}; setApplied(active); setParams(Object.fromEntries(Object.entries(active).filter(([, item]) => item !== undefined).map(([name, item]) => [name, String(item)]))); void search(active);}}/>)}</Stack>}
        {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
        {loading && questions.length === 0 && <Stack gap={2}>{[1, 2, 3].map(item => <Skeleton key={item} variant="rounded" height={170}/>)}</Stack>}
        {!loading && count === 0 && !error && <Card variant="outlined" sx={{textAlign: 'center', py: 6, px: 3}}><SchoolOutlinedIcon sx={{fontSize: 46, color: 'primary.main', mb: 1}}/><Typography variant="h5" fontWeight={800}>Nenhuma questão publicada para esses filtros</Typography><Typography color="text.secondary" sx={{mt: 1, maxWidth: 560, mx: 'auto'}}>Amplie os critérios ou aguarde a revisão do acervo. As provas importadas só entram no banco depois da conferência das respostas e justificativas.</Typography><Stack direction="row" justifyContent="center" gap={1} sx={{mt: 3}}><Button variant="outlined" onClick={clear}>Ver todos os filtros</Button>{user && <Button component={Link} to="/estudo-inteligente">Estudar com IA</Button>}</Stack></Card>}
        <Stack gap={2}>{questions.map(question => <Card key={question.id} variant="outlined" sx={{borderColor: 'divider', '&:hover': {borderColor: 'primary.light', boxShadow: '0 12px 28px #122b4310'}}}><CardContent sx={{p: 3}}><Stack direction="row" gap={1} flexWrap="wrap" sx={{mb: 1.5}}><Chip size="small" label={question.subject || 'Matéria não informada'} sx={{bgcolor: 'primary.light', color: 'primary.dark'}}/><Chip size="small" variant="outlined" label={`${question.banca} · ${question.year}`}/>{(question.contextText || originalStatement(question)) && <Chip size="small" variant="outlined" label="Com texto de apoio"/>}</Stack><Typography variant="h6" sx={{fontWeight: 700, lineHeight: 1.45}}>{question.text}</Typography><Box sx={{mt: 2, color: 'text.secondary'}}>{question.options.slice(0, 5).map((option, index) => <Typography key={index} variant="body2" sx={{mt: .6}}><Box component="span" sx={{fontWeight: 700, color: 'text.primary', mr: 1}}>{String.fromCharCode(65 + index)}.</Box>{optionText(option, index)}</Typography>)}</Box><Divider sx={{my: 2}}/><Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}><Typography variant="body2" color="text.secondary">{question.orgao} · {question.cargo}</Typography><Button component={Link} to={`/questoes/${question.id}`} variant="outlined">Estudar questão</Button></Stack></CardContent></Card>)}</Stack>
        {cursor && <Button variant="outlined" sx={{mt: 3}} disabled={loading} onClick={() => void search(applied, cursor)}>Carregar mais questões</Button>}
      </Box>
    </Stack>
  </Container>;
}
