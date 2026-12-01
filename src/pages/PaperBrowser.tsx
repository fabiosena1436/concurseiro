import {useEffect, useMemo, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Alert, Button, Card, CardContent, Container, Grid, MenuItem, Stack, TextField, Typography} from '@mui/material';
import {getPaperFacets, listPapers} from '../services/catalogService';
import type {Page} from '../services/catalogService';
import type {CatalogFilters, Paper, PaperFacets} from '../types/catalog';

const emptyFacets: PaperFacets = {bancas: [], materias: [], orgaos: [], cargos: [], anos: [], escolaridades: [], tipos: []};
const fields = [
  {key: 'banca', label: 'Banca', facet: 'bancas'},
  {key: 'cargo', label: 'Cargo', facet: 'cargos'},
  {key: 'subject', label: 'Matéria', facet: 'materias'},
  {key: 'year', label: 'Ano', facet: 'anos'},
  {key: 'orgao', label: 'Órgão', facet: 'orgaos'},
  {key: 'tipo', label: 'Tipo de concurso', facet: 'tipos'},
  {key: 'escolaridade', label: 'Escolaridade', facet: 'escolaridades'},
] as const;

function readFilters(query: string) {
  const params = new URLSearchParams(query);
  const filters: CatalogFilters = {};
  for (const {key} of fields) {
    const value = params.get(key)?.trim();
    if (!value) continue;
    if (key === 'year') {
      if (/^\d{4}$/.test(value)) filters.year = Number(value);
    } else {
      filters[key] = value;
    }
  }
  const search = params.get('search')?.trim();
  if (search) filters.search = search;
  return filters;
}

function TitleSearch({applied, onSearch}: {applied: string; onSearch: (value: string) => void}) {
  const [value, setValue] = useState(applied);
  return <Stack component="form" direction={{xs: 'column', sm: 'row'}} gap={1.5} alignItems={{sm: 'flex-start'}}
    onSubmit={event => {event.preventDefault(); onSearch(value);}}>
    <TextField size="small" fullWidth label="Palavra do título" value={value} onChange={event => setValue(event.target.value)}
      helperText="Usamos o primeiro termo com pelo menos dois caracteres. A busca considera até oito palavras distintas do início do título."
      slotProps={{htmlInput: {maxLength: 200}}}/>
    <Button variant="contained" type="submit">Buscar por título</Button>
  </Stack>;
}

function PaperResults({filters}: {filters: CatalogFilters}) {
  const [page, setPage] = useState<Page<Paper> | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef<symbol | null>(null);
  const pagination = useRef(false);

  useEffect(() => {
    const token = Symbol();
    request.current = token;
    void listPapers(filters).then(data => {
      if (request.current === token) setPage(data);
    }).catch((cause: unknown) => {
      if (request.current === token) setError(cause instanceof Error ? cause.message : 'Não foi possível consultar as provas.');
    });
    return () => {request.current = null;};
  }, [filters, retry]);

  const more = async () => {
    if (!page?.nextCursor || pagination.current || !request.current) return;
    const token = request.current;
    const cursor = page.nextCursor;
    pagination.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const data = await listPapers(filters, cursor);
      if (request.current !== token) return;
      setPage(current => current?.nextCursor === cursor ? {items: [...current.items, ...data.items], nextCursor: data.nextCursor} : current);
    } catch (cause) {
      if (request.current === token) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar mais provas.');
    } finally {
      pagination.current = false;
      if (request.current === token) setLoadingMore(false);
    }
  };

  if (!page) {
    if (!error) return <Alert severity="info">Consultando provas…</Alert>;
    return <Alert severity="error" action={<Button color="inherit" onClick={() => {setError(''); setRetry(value => value + 1);}}>Tentar novamente</Button>}>{error}</Alert>;
  }
  if (!page.items.length) return <Alert severity="info">Nenhuma prova encontrada para esta combinação. Ajuste o título ou remova um filtro.</Alert>;

  return <Stack gap={2}>
    <Typography variant="body2" color="text.secondary" aria-live="polite">
      {page.items.length} {page.items.length === 1 ? 'prova exibida' : 'provas exibidas'}
    </Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {page.items.map(paper => <Card key={paper.id} variant="outlined">
      <CardContent sx={{p: 3}}>
        <Typography variant="h6" fontWeight={800}>{paper.title} ({paper.year})</Typography>
        <Typography color="text.secondary" sx={{mt: 0.5}}>{[paper.banca, paper.orgao, paper.cargo, paper.escolaridade].filter(Boolean).join(' · ')}</Typography>
        <Typography variant="body2" sx={{mt: 1}}>{paper.materias.join(' · ')}</Typography>
        <Button component={Link} to={`/provas/${paper.id}`} variant="outlined" sx={{mt: 2}}>Abrir prova</Button>
      </CardContent>
    </Card>)}
    {page.nextCursor && <Button sx={{alignSelf: 'flex-start'}} onClick={() => void more()} disabled={loadingMore}>
      {loadingMore ? 'Carregando mais provas…' : 'Carregar mais provas'}
    </Button>}
  </Stack>;
}

export function PaperBrowser() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const filters = useMemo(() => readFilters(query), [query]);
  const [facets, setFacets] = useState<PaperFacets>(emptyFacets);
  const [facetError, setFacetError] = useState('');
  const [facetRetry, setFacetRetry] = useState(0);
  const [searchReset, setSearchReset] = useState(0);

  useEffect(() => {
    let active = true;
    void getPaperFacets().then(options => {
      if (active) setFacets(options);
    }).catch(() => {
      if (active) setFacetError('As opções de filtro estão indisponíveis. Você ainda pode buscar pelo título.');
    });
    return () => {active = false;};
  }, [facetRetry]);

  const choose = (key: keyof CatalogFilters, value: string) => {
    const next = new URLSearchParams(params);
    const selected = value.trim();
    if (selected) next.set(key, selected);
    else next.delete(key);
    if (next.toString() !== query) setParams(next);
  };

  return <Container maxWidth="lg" sx={{py: 4, pb: 8}}>
    <Typography variant="h4" component="h1" fontWeight={800} gutterBottom>Provas anteriores</Typography>
    <Typography color="text.secondary" sx={{mb: 3}}>Encontre uma prova publicada e consulte o PDF de origem.</Typography>
    <Card variant="outlined" sx={{mb: 3}}><CardContent sx={{p: 2.5}}>
      <Stack gap={2}>
        <TitleSearch key={`${filters.search ?? ''}:${searchReset}`} applied={filters.search ?? ''} onSearch={value => choose('search', value)}/>
        {facetError && <Alert severity="warning" action={<Button color="inherit" onClick={() => {
          setFacetError('');
          setFacetRetry(value => value + 1);
        }}>Tentar novamente</Button>}>{facetError}</Alert>}
        <Grid container spacing={2}>{fields.map(({key, label, facet}) => {
          const selected = String(filters[key] ?? '');
          const values = [...facets[facet]].sort((a, b) => key === 'year' ? Number(b) - Number(a) : a.localeCompare(b, 'pt-BR'));
          if (selected && !values.includes(selected)) values.unshift(selected);
          return <Grid key={key} size={{xs: 12, sm: 6, md: 4}}>
            <TextField select label={label} size="small" value={selected} onChange={event => choose(key, event.target.value)} fullWidth>
              <MenuItem value="">Todos</MenuItem>
              {values.map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
            </TextField>
          </Grid>;
        })}</Grid>
        <Button sx={{alignSelf: 'flex-start'}} onClick={() => {if (query) setParams({}); setSearchReset(value => value + 1);}}>Limpar filtros</Button>
      </Stack>
    </CardContent></Card>
    <PaperResults key={query} filters={filters}/>
  </Container>;
}
