import {useEffect, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Container, Grid, MenuItem, Stack, TextField, Typography} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {countQuestions, getQuestionFacets} from '../services/catalogService';
import type {QuestionFacets} from '../types/catalog';

const emptyFacets: QuestionFacets = {bancas: [], materias: [], assuntos: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
export const Home = () => {
  const navigate = useNavigate();
  const [facets, setFacets] = useState<QuestionFacets>(emptyFacets);
  const [total, setTotal] = useState<number | null>(null);
  const [subject, setSubject] = useState('');
  const [banca, setBanca] = useState('');
  const [year, setYear] = useState('');
  const [optionsError, setOptionsError] = useState(false);
  const [countError, setCountError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void getQuestionFacets().then(options => {if (active) setFacets(options);}).catch(() => {if (active) setOptionsError(true);});
    void countQuestions({}).then(amount => {if (active) setTotal(amount.count);}).catch(() => {if (active) setCountError(true);});
    return () => {active = false;};
  }, [retry]);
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
        <Grid size={{xs: 12, md: 7}}>
          <Typography component="h1" sx={{fontSize: {xs: '2.7rem', md: '4.5rem'}, fontWeight: 850, letterSpacing: '-.055em', lineHeight: 1.06, maxWidth: 740}}>Seu próximo acerto começa com a <Box component="span" sx={{color: 'primary.main'}}>questão certa.</Box></Typography>
          <Typography sx={{fontSize: {xs: '1.05rem', md: '1.2rem'}, color: 'text.secondary', mt: 3, maxWidth: 620}}>Filtre por matéria e banca, resolva questões de provas reais e acompanhe seu progresso. Use a IA como apoio quando quiser aprofundar o estudo.</Typography>
          <Stack direction={{xs: 'column', sm: 'row'}} gap={1.5} sx={{mt: 4}}><Button component={Link} to="/questoes" variant="contained" size="large">Explorar questões</Button><Button component={Link} to="/provas" variant="outlined" size="large">Consultar provas</Button></Stack>
        </Grid>
        <Grid size={{xs: 12, md: 5}}><Card variant="outlined" sx={{borderColor: '#cbdcdd', boxShadow: '0 24px 60px #183b5518', overflow: 'hidden'}}><Box sx={{bgcolor: '#163c51', color: 'white', p: 3}}><Typography variant="h5" fontWeight={800}>O que você quer estudar?</Typography><Typography role="status" sx={{color: '#d7e5e9', mt: .7}}>{countError ? 'Contagem indisponível no momento.' : total === null ? 'Consultando o banco de questões…' : `${total} ${total === 1 ? 'questão publicada' : 'questões publicadas'} no acervo`}</Typography></Box><CardContent sx={{p: 3}}><Stack gap={2} component="form" onSubmit={event => {event.preventDefault(); search();}}>
          <TextField select label="Matéria" value={subject} onChange={event => setSubject(event.target.value)} fullWidth><MenuItem value="">Todas as matérias</MenuItem>{facets.materias.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <TextField select label="Banca" value={banca} onChange={event => setBanca(event.target.value)} fullWidth><MenuItem value="">Todas as bancas</MenuItem>{facets.bancas.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <TextField select label="Ano" value={year} onChange={event => setYear(event.target.value)} fullWidth><MenuItem value="">Todos os anos</MenuItem>{facets.anos.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField>
          <Button startIcon={<SearchRoundedIcon/>} variant="contained" size="large" type="submit">Encontrar questões</Button>
          {total === 0 && <Typography variant="body2" color="text.secondary">Ainda não há questões publicadas. Você pode consultar as provas disponíveis.</Typography>}
          {(optionsError || countError) && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={() => {setOptionsError(false); setCountError(false); setRetry(value => value + 1);}}>Tentar novamente</Button>}>Alguns dados do acervo não carregaram. Você ainda pode abrir a página de questões.</Alert>}
        </Stack></CardContent></Card></Grid>
      </Grid></Container>
    </Box>
  </>;
};
