import {useEffect, useMemo, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Alert, Button, Card, CardContent, Container, Grid, MenuItem, Stack, TextField, Typography} from '@mui/material';
import {getQuestionFacets, listPapers} from '../services/catalogService';
import type {CatalogFilters, Paper, QuestionFacets} from '../types/catalog';

const emptyFacets: QuestionFacets = {bancas: [], materias: [], assuntos: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
const fields: Array<{key: keyof CatalogFilters; label: string; facet: keyof QuestionFacets}> = [
  {key: 'banca', label: 'Banca', facet: 'bancas'}, {key: 'cargo', label: 'Cargo', facet: 'cargos'},
  {key: 'subject', label: 'Matéria', facet: 'materias'}, {key: 'year', label: 'Ano', facet: 'anos'},
  {key: 'orgao', label: 'Órgão', facet: 'orgaos'}, {key: 'escolaridade', label: 'Escolaridade', facet: 'escolaridades'},
];

export function PaperBrowser() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<CatalogFilters>(() => {
    const initial: CatalogFilters = {};
    for (const {key} of fields) {const value = params.get(key); if (value) Object.assign(initial, {[key]: key === 'year' ? Number(value) : value});}
    return initial;
  });
  const [facets, setFacets] = useState<QuestionFacets>(emptyFacets);
  const [items, setItems] = useState<Paper[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const query = useMemo(() => JSON.stringify(filters), [filters]);

  useEffect(() => {
    void Promise.all([getQuestionFacets(), listPapers()]).then(([options, papers]) => {
      const values = (key: keyof QuestionFacets, entries: string[]) => [...new Set([...options[key], ...entries].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      setFacets({...options, bancas: values('bancas', papers.items.map(p => p.banca)), cargos: values('cargos', papers.items.map(p => p.cargo)), materias: values('materias', papers.items.flatMap(p => p.materias)), anos: values('anos', papers.items.map(p => String(p.year))), orgaos: values('orgaos', papers.items.map(p => p.orgao)), escolaridades: values('escolaridades', papers.items.map(p => p.escolaridade))});
    }).catch(() => setError('Não foi possível carregar as opções das provas.'));
  }, []);
  useEffect(() => {
    let active = true;
    void listPapers(JSON.parse(query) as CatalogFilters).then(page => {if (active) {setItems(page.items); setCursor(page.nextCursor); setError('');}}).catch(cause => {if (active) setError(cause instanceof Error ? cause.message : 'Falha na consulta.');}).finally(() => {if (active) setBusy(false);});
    return () => {active = false;};
  }, [query]);
  const choose = (key: keyof CatalogFilters, value: string) => {
    const next = {...filters, [key]: key === 'year' && value ? Number(value) : value || undefined};
    setBusy(true); setFilters(next);
    setParams(Object.fromEntries(Object.entries(next).filter(([, item]) => item !== undefined).map(([name, item]) => [name, String(item)])), {replace: true});
  };
  const clear = () => {setBusy(true); setFilters({}); setParams({}, {replace: true});};
  const more = async () => {
    if (!cursor) return;
    setBusy(true);
    try {const page = await listPapers(filters, cursor); setItems(previous => [...previous, ...page.items]); setCursor(page.nextCursor);} catch (cause) {setError(cause instanceof Error ? cause.message : 'Falha ao carregar mais provas.');} finally {setBusy(false);}
  };

  return <Container maxWidth="lg" sx={{py: 4, pb: 8}}>
    <Typography variant="overline" sx={{color: 'primary.main', fontWeight: 800}}>ACERVO DE PROVAS</Typography>
    <Typography variant="h4" component="h1" fontWeight={800} gutterBottom>Provas anteriores</Typography>
    <Typography color="text.secondary" sx={{mb: 3}}>Escolha entre as provas publicadas e consulte o PDF de origem.</Typography>
    <Card variant="outlined" sx={{mb: 3}}><CardContent sx={{p: 2.5}}><Grid container spacing={2}>{fields.map(({key, label, facet}) => <Grid key={key} size={{xs: 12, sm: 6, md: 4}}><TextField select label={label} size="small" value={String(filters[key] ?? '')} onChange={event => choose(key, event.target.value)} fullWidth><MenuItem value="">Todos</MenuItem>{facets[facet].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}</TextField></Grid>)}</Grid><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{mt: 2}}><Typography variant="body2" color="text.secondary">{busy ? 'Consultando provas…' : `${items.length} ${items.length === 1 ? 'prova exibida' : 'provas exibidas'}`}</Typography><Button onClick={clear} disabled={busy || Object.values(filters).every(value => !value)}>Limpar filtros</Button></Stack></CardContent></Card>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
    {!busy && !items.length && !error && <Alert severity="info">Nenhuma prova encontrada para esta combinação. Remova um filtro para ampliar a busca.</Alert>}
    <Stack gap={2}>{items.map(paper => <Card key={paper.id} variant="outlined"><CardContent sx={{p: 3}}><Typography variant="h6" fontWeight={800}>{paper.title} ({paper.year})</Typography><Typography color="text.secondary" sx={{mt: .5}}>{paper.banca} · {paper.orgao} · {paper.cargo} · {paper.escolaridade}</Typography><Typography variant="body2" sx={{mt: 1}}>{paper.materias.join(' · ')}</Typography><Button component={Link} to={`/provas/${paper.id}`} variant="outlined" sx={{mt: 2}}>Abrir prova</Button></CardContent></Card>)}</Stack>
    {cursor && <Button sx={{mt: 2}} onClick={() => void more()} disabled={busy}>Carregar mais provas</Button>}
  </Container>;
}
