import {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Box, Button, Card, CardContent, Chip, Container, Grid, MenuItem, Stack, TextField, Typography} from '@mui/material';
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import PsychologyOutlinedIcon from '@mui/icons-material/PsychologyOutlined';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {countQuestions, getQuestionFacets} from '../services/catalogService';
import {useAuth} from '../hooks/useAuth';
import type {QuestionFacets} from '../types/catalog';

const emptyFacets: QuestionFacets = {bancas: [], materias: [], assuntos: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
const paths = [
  {icon: <FactCheckOutlinedIcon/>, title: 'Questões por filtro', description: 'Escolha matéria, banca e assunto. Veja o que está disponível antes de começar.', to: '/questoes', action: 'Explorar questões'},
  {icon: <AutoStoriesOutlinedIcon/>, title: 'Provas de origem', description: 'Encontre cadernos anteriores com banca, cargo, ano e fonte identificados.', to: '/provas', action: 'Ver provas'},
  {icon: <PsychologyOutlinedIcon/>, title: 'Estudo com IA', description: 'Receba orientação no seu estudo e pratique questões autorais identificadas como IA.', to: '/estudo-inteligente', action: 'Abrir assistente'},
];

export const Home = () => {
  const {user} = useAuth();
  const navigate = useNavigate();
  const [facets, setFacets] = useState<QuestionFacets>(emptyFacets);
  const [total, setTotal] = useState<number | null>(null);
  const [subject, setSubject] = useState('');
  const [banca, setBanca] = useState('');
  const [year, setYear] = useState('');
  useEffect(() => {void Promise.all([getQuestionFacets(), countQuestions({})]).then(([options, amount]) => {setFacets(options); setTotal(amount.count);}).catch(() => undefined);}, []);
  const search = () => {
    const params = new URLSearchParams();
    if (subject) params.set('subject', subject);
    if (banca) params.set('banca', banca);
    if (year) params.set('year', year);
    void navigate(`/questoes${params.size ? `?${params}` : ''}`);
  };
  return <>
    <Box sx={{bgcolor: '#edf4f5', backgroundImage: 'radial-gradient(circle at 90% 8%, #d8ece9 0, transparent 36%)', borderBottom: '1px solid #dce8eb', py: {xs: 6, md: 10}}}>
      <Container maxWidth="lg"><Grid container spacing={{xs: 5, md: 8}} alignItems="center">
        <Grid size={{xs: 12, md: 7}}><Chip label="UM ESTUDO MAIS DIRETO" sx={{bgcolor: '#d6ebe5', color: '#0d604d', fontWeight: 800, letterSpacing: '.08em', mb: 3}}/>
          <Typography component="h1" sx={{fontSize: {xs: '2.7rem', md: '4.5rem'}, fontWeight: 850, letterSpacing: '-.055em', lineHeight: 1.06, maxWidth: 740}}>Seu próximo acerto começa com a <Box component="span" sx={{color: 'primary.main'}}>questão certa.</Box></Typography>
          <Typography sx={{fontSize: {xs: '1.05rem', md: '1.2rem'}, color: 'text.secondary', mt: 3, maxWidth: 620}}>Filtre por matéria e banca, resolva questões de provas reais e acompanhe seu progresso. Use a IA como apoio quando quiser aprofundar o estudo.</Typography>
          <Stack direction={{xs: 'column', sm: 'row'}} gap={1.5} sx={{mt: 4}}><Button component={Link} to="/questoes" variant="contained" size="large">Explorar questões</Button><Button component={Link} to="/provas" variant="outlined" size="large">Consultar provas</Button></Stack>
          <Stack direction="row" flexWrap="wrap" gap={2.5} sx={{mt: 4, color: 'text.secondary'}}><Typography variant="body2">Provas com fonte identificada</Typography><Typography variant="body2">Gabaritos revisados antes da publicação</Typography><Typography variant="body2">IA identificada separadamente</Typography></Stack>
        </Grid>
        <Grid size={{xs: 12, md: 5}}><Card variant="outlined" sx={{borderColor: '#cbdcdd', boxShadow: '0 24px 60px #183b5518', overflow: 'hidden'}}><Box sx={{bgcolor: '#163c51', color: 'white', p: 3}}><Typography variant="overline" sx={{color: '#a8ddcf', fontWeight: 800}}>ENCONTRE SEU FOCO</Typography><Typography variant="h5" fontWeight={800}>O que você quer estudar?</Typography><Typography sx={{color: '#d7e5e9', mt: .7}}>{total === null ? 'Consultando o banco de questões...' : `${total} ${total === 1 ? 'questão publicada' : 'questões publicadas'} no acervo`}</Typography></Box><CardContent sx={{p: 3}}><Stack gap={2}>
          <TextField select label="Matéria" value={subject} onChange={event => setSubject(event.target.value)} fullWidth><MenuItem value="">Todas as matérias</MenuItem>{facets.materias.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <TextField select label="Banca" value={banca} onChange={event => setBanca(event.target.value)} fullWidth><MenuItem value="">Todas as bancas</MenuItem>{facets.bancas.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <TextField select label="Ano" value={year} onChange={event => setYear(event.target.value)} fullWidth><MenuItem value="">Todos os anos</MenuItem>{facets.anos.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <Button startIcon={<SearchRoundedIcon/>} variant="contained" size="large" onClick={search}>Encontrar questões</Button>
          {total === 0 && <Typography variant="body2" color="text.secondary">O primeiro lote está em revisão. Você pode explorar os filtros e estudar com a IA enquanto isso.</Typography>}
        </Stack></CardContent></Card></Grid>
      </Grid></Container>
    </Box>
    <Container maxWidth="lg" sx={{py: {xs: 6, md: 9}}}><Typography variant="overline" sx={{color: 'primary.main', fontWeight: 800, letterSpacing: '.12em'}}>ESCOLHA SEU CAMINHO</Typography><Typography variant="h4" component="h2" sx={{mt: 1, mb: 1}}>Tudo começa por um objetivo claro</Typography><Typography color="text.secondary" sx={{mb: 4}}>Questões, provas e assistência ao estudo em espaços separados e fáceis de encontrar.</Typography><Grid container spacing={3}>{paths.map(path => <Grid key={path.title} size={{xs: 12, md: 4}}><Card variant="outlined" sx={{height: '100%', borderColor: 'divider'}}><CardContent sx={{p: 3}}><Box sx={{width: 50, height: 50, display: 'grid', placeItems: 'center', color: 'primary.main', bgcolor: 'primary.light', borderRadius: 2, mb: 2}}>{path.icon}</Box><Typography variant="h6" fontWeight={800}>{path.title}</Typography><Typography color="text.secondary" sx={{mt: 1, minHeight: 76}}>{path.description}</Typography><Button component={Link} to={path.to === '/estudo-inteligente' && !user ? '/login' : path.to} sx={{px: 0, mt: 1}}>{path.action}</Button></CardContent></Card></Grid>)}</Grid></Container>
    <Box sx={{bgcolor: '#163c51', color: 'white', py: 6}}><Container maxWidth="lg"><Stack direction={{xs: 'column', md: 'row'}} justifyContent="space-between" alignItems={{md: 'center'}} gap={3}><Box><Typography variant="h5" fontWeight={800}>Sua preparação, uma questão de cada vez</Typography><Typography sx={{color: '#d7e5e9', mt: 1}}>Monte um treino com as questões disponíveis e volte para acompanhar seus resultados.</Typography></Box><Button component={Link} to="/questoes" variant="contained" sx={{bgcolor: 'white', color: '#163c51', '&:hover': {bgcolor: '#d7e5e9'}}}>Montar meu treino</Button></Stack></Container></Box>
  </>;
};
