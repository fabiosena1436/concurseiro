import {useEffect, useState} from 'react';
import {Link, useParams, useSearchParams} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Container, Stack, TextField, Typography} from '@mui/material';
import {getPaper, listPapers, pdfUrl} from '../services/catalogService';
import type {CatalogFilters, Paper} from '../types/catalog';

const empty: CatalogFilters = {};
export function PaperCatalog() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<CatalogFilters>(() => ({...empty, search: params.get('search') || undefined}));
  const [items, setItems] = useState<Paper[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = async (next?: string) => {
    setBusy(true); setError('');
    try {const page = await listPapers(filters, next); setItems(prev => next ? [...prev, ...page.items] : page.items); setCursor(page.nextCursor);}
    catch (e) {setError(e instanceof Error ? e.message : 'Falha na consulta.');}
    finally {setBusy(false);}
  };
  useEffect(() => {void search(); /* initial query */}, []); // eslint-disable-line react-hooks/exhaustive-deps
  const field = (key: keyof CatalogFilters, label: string) => <TextField label={label} size="small" value={filters[key] ?? ''} onChange={e => setFilters({...filters, [key]: key === 'year' && e.target.value ? Number(e.target.value) : e.target.value})} />;
  return <Container maxWidth="lg" sx={{py: 4}}>
    <Typography variant="h4" component="h1" gutterBottom>Provas anteriores</Typography>
    <Typography color="text.secondary" sx={{mb: 3}}>Encontre PDFs de provas reais cadastradas e confira sua origem.</Typography>
    <Stack direction="row" flexWrap="wrap" gap={1.5} sx={{mb: 2}}>{field('search','Palavra do título')}{field('banca','Banca')}{field('tipo','Tipo de concurso')}{field('orgao','Órgão')}{field('cargo','Cargo')}{field('subject','Matéria')}{field('escolaridade','Escolaridade')}<TextField label="Ano" type="number" size="small" value={filters.year ?? ''} onChange={e => setFilters({...filters, year: e.target.value ? Number(e.target.value) : undefined})} /></Stack>
    <Stack direction="row" gap={1} sx={{mb: 3}}><Button variant="contained" onClick={() => void search()} disabled={busy}>Buscar</Button><Button onClick={() => {setFilters({}); setBusy(true); void listPapers().then(page => {setItems(page.items); setCursor(page.nextCursor); setError('');}).catch(e => setError(String(e))).finally(() => setBusy(false));}}>Limpar filtros</Button></Stack>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}
    {!busy && !items.length && !error && <Alert severity="info">Nenhuma prova encontrada. Ajuste os filtros ou limpe a busca.</Alert>}
    <Stack gap={2}>{items.map(p => <Card key={p.id}><CardContent><Typography variant="h6">{p.title} ({p.year})</Typography><Typography color="text.secondary">{p.banca} · {p.orgao} · {p.cargo} · {p.escolaridade}</Typography><Typography variant="body2">{p.materias.join(', ')}</Typography><Button component={Link} to={`/provas/${p.id}`} sx={{mt: 1}}>Ver prova</Button></CardContent></Card>)}</Stack>
    {cursor && <Button sx={{mt: 2}} onClick={() => void search(cursor)} disabled={busy}>Carregar mais</Button>}
  </Container>;
}

function safeHttps(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : undefined;
  } catch {
    return undefined;
  }
}

function storedPdfLink(path: string | undefined, id: string, kind: 'exam' | 'answer') {
  if (!path?.startsWith(`papers/${id}/${kind}-`)) return undefined;
  try {return pdfUrl(path);}
  catch {return undefined;}
}

function legacyAnswerLink(notes: string | undefined, source: URL | undefined) {
  const match = /\bGabarito final oficial:\s*(https:\/\/[^\s<>"']+)/iu.exec(notes ?? '');
  const url = safeHttps(match?.[1]?.replace(/[.,;)]+$/, ''));
  return url && source && url.origin === source.origin ? url.href : undefined;
}

function PaperDetailPage({id}: {id: string}) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void getPaper(id).then(data => {
      if (active) setPaper(data);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Prova indisponível.');
    });
    return () => {active = false;};
  }, [id, retry]);

  if (!paper) return <Container maxWidth="md" sx={{py: 4}}>
    {error ? <Alert severity="error" action={<Button color="inherit" onClick={() => {setError(''); setRetry(value => value + 1);}}>Tentar novamente</Button>}>{error}</Alert>
      : <Alert severity="info">Carregando prova…</Alert>}
  </Container>;

  const source = safeHttps(paper.sourceUrl);
  const examUrl = storedPdfLink(paper.pdfPath, paper.id, 'exam');
  const answerUrl = storedPdfLink(paper.answerKeyPath, paper.id, 'answer') ?? legacyAnswerLink(paper.notes, source);

  return <Container maxWidth="md" sx={{py: 4}}>
    <Typography variant="h4" component="h1">{paper.title} ({paper.year})</Typography>
    <Typography sx={{mt: 2}}>Banca: {paper.banca} · Concurso: {paper.concurso} · Órgão: {paper.orgao}</Typography>
    <Typography>Tipo: {paper.tipo} · Cargo: {paper.cargo} · Escolaridade: {paper.escolaridade}</Typography>
    <Typography>Matérias: {paper.materias.join(', ')}</Typography>
    {paper.notes && <Typography sx={{mt: 2, overflowWrap: 'anywhere'}}>{paper.notes}</Typography>}
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{mt: 3, mb: 1}}>
      {examUrl && <Button href={examUrl} target="_blank" rel="noopener noreferrer" variant="contained">Abrir PDF</Button>}
      {answerUrl && <Button href={answerUrl} target="_blank" rel="noopener noreferrer" variant="outlined">Abrir gabarito oficial</Button>}
      <Button component={Link} to={`/questoes?${new URLSearchParams({paperId: paper.id})}`}>Ver questões desta prova</Button>
    </Stack>
    {!examUrl && <Typography variant="body2" color="text.secondary">PDF da prova indisponível nesta página.</Typography>}
    {!answerUrl && <Typography variant="body2" color="text.secondary">Gabarito oficial indisponível nesta página.</Typography>}
    {source && <Box sx={{mt: 2}}><Button href={source.href} target="_blank" rel="noopener noreferrer">Abrir fonte original</Button></Box>}
    {paper.attribution && <Box sx={{mt: 1}}>{paper.attribution}</Box>}
  </Container>;
}

export function PaperDetails() {
  const {id = ''} = useParams();
  return <PaperDetailPage key={id} id={id}/>;
}

