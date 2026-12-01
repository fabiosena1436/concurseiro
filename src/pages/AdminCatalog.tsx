import {useCallback, useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {Alert, Box, Button, Card, CardContent, Checkbox, Container, FormControlLabel, MenuItem, Stack, Tab, Tabs, TextField, Typography} from '@mui/material';
import {adminStats, deletePaper, deleteQuestion, downloadPaperPdf, getAiProviderStatus, getTaxonomy, importDrafts, listPapers, listQuestions, reviewSourceCandidate, savePaper, saveQuestion, saveTaxonomy, uploadPdf} from '../services/catalogService';
import type {PaperSuggestion} from '../services/catalogService';
import type {BankQuestion, Paper, Taxonomy} from '../types/catalog';
import {SourceDiscovery} from './SourceDiscovery';
import {PaperReview} from './PaperReview';
import {splitPaperText} from '../services/paperText';
import {CUIDADOR_KEY_URL, verifiedAnswerForDraft} from '../services/verifiedAnswerKeys';
import {questionPublicationIssues, reviewWarnings} from '../../supabase/functions/_shared/catalogCore.mjs';

const newPaper = (): Paper => ({id: crypto.randomUUID(), title: '', year: new Date().getFullYear(), banca: '', concurso: '', orgao: '', tipo: '', cargo: '', escolaridade: '', materias: [], pdfPath: '', status: 'draft', rightsConfirmed: false});
const newQuestion = (paper?: Paper): BankQuestion => ({id: '', paperId: paper?.id ?? '', sourceText: '', text: '', format: 'multiple', options: ['', '', '', '', ''], correctAnswer: null, explanation: '', subject: '', topic: '', banca: paper?.banca ?? '', year: paper?.year ?? 0, concurso: paper?.concurso ?? '', tipo: paper?.tipo ?? '', orgao: paper?.orgao ?? '', cargo: paper?.cargo ?? '', escolaridade: paper?.escolaridade ?? '', adapted: false, status: 'draft', warnings: [], version: 0});
const emptyTaxonomy: Taxonomy = {bancas: [], concursos: [], orgaos: [], tipos: [], cargos: [], escolaridades: [], materias: [], assuntos: []};
const providerNames: Record<string, string> = {gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter'};
const suggested = (value: unknown, fallback: string) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : fallback;
function applyPaperSuggestion(paper: Paper, proposal: PaperSuggestion | null | undefined, userBanca: string): Paper {
  if (!proposal || typeof proposal !== 'object') return paper;
  const materias = Array.isArray(proposal.materias) ? proposal.materias.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim().slice(0, 160)).slice(0, 5) : [];
  return {...paper, banca: userBanca || suggested(proposal.banca, paper.banca), concurso: suggested(proposal.concurso, paper.concurso), orgao: suggested(proposal.orgao, paper.orgao), tipo: suggested(proposal.tipo, paper.tipo), cargo: suggested(proposal.cargo, paper.cargo), escolaridade: suggested(proposal.escolaridade, paper.escolaridade), materias: materias.length ? materias : paper.materias};
}

const parseList = (value: string, delimiter: string) => [...new Set(value.split(delimiter).map(item => item.trim()).filter(Boolean))];
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

export function AdminCatalog() {
  const [tab, setTab] = useState(5);
  const [reviewPaperId, setReviewPaperId] = useState<string | null>(null);
  const [readingCatalog, setReadingCatalog] = useState(true);
  const [reviewQuery, setReviewQuery] = useState('');
  const [papers, setPapers] = useState<Paper[]>([]);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [paper, setPaperState] = useState<Paper>(newPaper);
  const [question, setQuestionState] = useState<BankQuestion>(newQuestion);
  const [paperSubjects, setPaperSubjects] = useState<string | null>(null);
  const [sourceLink, setSourceLink] = useState<{candidateId: string; paperId: string} | null>(null);
  const [questionWarnings, setQuestionWarnings] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [answerFile, setAnswerFile] = useState<File | null>(null);
  const [raw, setRaw] = useState('');
  const [importProgress, setImportProgress] = useState('');
  const [drafts, setDrafts] = useState<BankQuestion[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [quickPdf, setQuickPdf] = useState<File | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickYear, setQuickYear] = useState(new Date().getFullYear());
  const [quickBanca, setQuickBanca] = useState('');
  const [quickPaperReady, setQuickPaperReady] = useState(false);
  const [aiProviders, setAiProviders] = useState<string[]>([]);
  const [manualEditorOpen, setManualEditorOpen] = useState(false);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof adminStats>> | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(emptyTaxonomy);
  const [taxonomyInput, setTaxonomyInput] = useState<Partial<Record<keyof Taxonomy, string>>>({});
  const [cursors, setCursors] = useState<{paperDraft: string | null; paperPublished: string | null; questionDraft: string | null; questionPublished: string | null; questionArchived: string | null}>({paperDraft: null, paperPublished: null, questionDraft: null, questionPublished: null, questionArchived: null});
  const refresh = useCallback(async () => {
    const results = await Promise.allSettled([
      Promise.all([listPapers({}, undefined, 'draft'), listPapers()]).then(([draft, published]) => {
        setPapers([...draft.items, ...published.items]);
        setCursors(current => ({...current, paperDraft: draft.nextCursor, paperPublished: published.nextCursor}));
      }),
      Promise.all([listQuestions({}, undefined, 'draft'), listQuestions(), listQuestions({}, undefined, 'archived')]).then(([draft, published, archived]) => {
        setQuestions([...draft.items, ...published.items, ...archived.items]);
        setCursors(current => ({...current, questionDraft: draft.nextCursor, questionPublished: published.nextCursor, questionArchived: archived.nextCursor}));
      }),
      adminStats().then(setStats),
    ]);
    setReadingCatalog(false);
    const failed = results.find(result => result.status === 'rejected');
    if (failed) setError(`Não foi possível atualizar todos os dados do acervo. ${messageOf(failed.reason)}`);
  }, []);
  const loadMore = async (kind: 'paper' | 'question', status: 'draft' | 'published' | 'archived') => {const key = kind === 'paper' ? (status === 'draft' ? 'paperDraft' : 'paperPublished') : (status === 'draft' ? 'questionDraft' : status === 'archived' ? 'questionArchived' : 'questionPublished'); const cursor = cursors[key]; if (!cursor) return; setBusy(true); try {if (kind === 'paper') {const page = await listPapers({}, cursor, status === 'draft' ? 'draft' : undefined); setPapers(prev => [...prev, ...page.items]); setCursors(prev => ({...prev, [key]: page.nextCursor}));} else {const page = await listQuestions({}, cursor, status === 'published' ? undefined : status); setQuestions(prev => [...prev, ...page.items]); setCursors(prev => ({...prev, [key]: page.nextCursor}));}} catch(e) {setError(String(e));} finally {setBusy(false);}};
  useEffect(() => {void refresh(); void getTaxonomy().then(setTaxonomy).catch(e => setError(messageOf(e))); void getAiProviderStatus().then(result => setAiProviders(result.configured)).catch(e => setError(messageOf(e)));}, [refresh]);
  const run = async (job: () => Promise<void>) => {setBusy(true); setError(''); setMessage(''); try {await job(); await refresh();} catch(e) {setError(e instanceof Error ? e.message : 'Operação falhou.');} finally {setBusy(false);}};
  const setPaper = (next: Paper) => {setPaperState(next); setPaperSubjects(null);};
  const setQuestion = (next: BankQuestion) => {setQuestionState(next); setQuestionWarnings(null);};
  const updatePaper = (key: keyof Paper, value: unknown) => setPaperState(current => ({...current, [key]: value}));
  const updateQuestion = (key: keyof BankQuestion, value: unknown) => setQuestionState(current => ({...current, [key]: value}));
  const openReview = (id: string) => {setReviewPaperId(id); setTab(5);};
  const editPaper = (next: Paper) => {setPaper(next); setPdf(null); setAnswerFile(null); setTab(1);};
  const saveCurrentPaper = (status: Paper['status']) => run(async () => {
    const materias = paperSubjects === null ? paper.materias : parseList(paperSubjects, ',');
    if (!paper.title.trim() || !Number.isInteger(paper.year) || paper.year < 1900 || paper.year > new Date().getFullYear() + 1) throw new Error('Preencha o título e um ano válido para salvar.');
    if (!materias.length || materias.length > 5) throw new Error('Informe de uma a cinco matérias separadas por vírgula.');
    if (!paper.pdfPath && !pdf) throw new Error('Selecione o PDF da prova.');
    if (status === 'published' && (!paper.rightsConfirmed || [paper.banca, paper.concurso, paper.orgao, paper.tipo, paper.cargo, paper.escolaridade, ...materias].some(value => !value.trim() || /^a (confirmar|identificar)$/i.test(value.trim())))) {
      throw new Error('Confira os metadados e confirme o direito de disponibilizar os arquivos antes de publicar.');
    }
    let next = {...paper, materias, status};
    if (pdf) {
      next = {...next, pdfPath: await uploadPdf(paper.id, pdf, 'exam')};
      updatePaper('pdfPath', next.pdfPath);
      setPdf(null);
    }
    if (answerFile) {
      next = {...next, answerKeyPath: await uploadPdf(paper.id, answerFile, 'answer')};
      updatePaper('answerKeyPath', next.answerKeyPath);
      setAnswerFile(null);
    }
    const saved = await savePaper(next);
    setPaper({...next, updatedAt: saved.updatedAt ?? next.updatedAt});
    setPdf(null);
    setAnswerFile(null);
    if (sourceLink?.paperId === next.id) {
      try {
        await reviewSourceCandidate(sourceLink.candidateId, 'accepted', next.id);
        setSourceLink(null);
      } catch (cause) {
        await refresh();
        throw new Error(`A prova foi salva. A fonte ainda precisa ser vinculada. ${messageOf(cause)}`);
      }
    }
    setMessage(status === 'published' ? 'Prova publicada salva.' : 'Rascunho da prova salvo.');
  });
  const saveCurrentQuestion = (status: BankQuestion['status']) => run(async () => {
    const warnings = questionWarnings === null ? question.warnings : parseList(questionWarnings, '\n');
    const next = {...question, warnings: status === 'published' ? reviewWarnings(warnings) : warnings, status};
    if (status === 'published') {
      const issues = questionPublicationIssues(next);
      if (issues.length) throw new Error(issues.join(' '));
    }
    const saved = await saveQuestion(next);
    setQuestion({...next, id: saved.id, version: saved.version});
    setMessage(status === 'published' ? 'Questão publicada salva.' : 'Alterações da questão salvas.');
  });
  const importText = () => run(async () => {
    const chunks = splitPaperText(raw);
    const collected: BankQuestion[] = [];
    try {
      for (let index = 0; index < chunks.length; index++) {
        setImportProgress(`Organizando bloco ${index + 1} de ${chunks.length}...`);
        const result = await importDrafts(question.paperId, chunks[index]);
        collected.push(...result.drafts);
        setDrafts([...collected]);
      }
    } finally {
      setImportProgress('');
    }
    setMessage(`${collected.length} rascunhos organizados em ${chunks.length} blocos. Confira cada um com o texto de origem.`);
  });
  const importPdf = async (existing?: Paper) => {
    if (!existing && (!quickPdf || !quickTitle.trim())) return;
    setBusy(true); setError(''); setMessage('');
    let savedPaper = !!existing;
    try {
      setImportProgress('Lendo o texto do PDF...');
      const sourcePdf = existing ? await downloadPaperPdf(existing) : quickPdf!;
      const {extractPaperPdfText} = await import('../services/pdfText');
      const text = await extractPaperPdfText(sourcePdf, (page, total) => setImportProgress(`Lendo página ${page} de ${total}...`));
      const chunks = splitPaperText(text);
      if (!existing && papers.some(item => item.title.toLocaleLowerCase('pt-BR') === quickTitle.trim().toLocaleLowerCase('pt-BR') && item.year === quickYear && item.status === 'draft')) throw new Error('Já existe um rascunho com este nome e ano. Use “Retomar importação” abaixo.');
      let draft: Paper;
      if (existing) {
        draft = existing;
      } else {
        const initial: Paper = {...newPaper(), title: quickTitle.trim(), year: quickYear, banca: quickBanca.trim() || 'A confirmar', concurso: quickTitle.trim(), orgao: 'A confirmar', tipo: 'Concurso público', cargo: 'A confirmar', escolaridade: 'A confirmar', materias: ['A confirmar'], notes: 'Importado com IA. Confira ano, banca, cargo, matérias, origem e direitos antes de publicar.'};
        setImportProgress('Enviando o PDF e criando a prova privada...');
        draft = {...initial, pdfPath: await uploadPdf(initial.id, sourcePdf, 'exam')};
        const saved = await savePaper(draft);
        draft = {...draft, updatedAt: saved.updatedAt};
        savedPaper = true;
      }
      setQuickPaperReady(true); setPaper(draft); setReviewPaperId(draft.id); setQuestion(newQuestion(draft)); setRaw(text);
      const collected: BankQuestion[] = [];
      const used = new Set<string>();
      for (let index = 0; index < chunks.length; index++) {
        setImportProgress(`IA organizando bloco ${index + 1} de ${chunks.length}...`);
        const result = await importDrafts(draft.id, chunks[index]);
        collected.push(...result.drafts); setDrafts([...collected]);
        if (result.provider) used.add(result.provider);
        if (!existing && index === 0 && result.paper) {
          draft = applyPaperSuggestion(draft, result.paper, quickBanca.trim());
          const saved = await savePaper(draft);
          draft = {...draft, updatedAt: saved.updatedAt ?? draft.updatedAt};
          setPaper(draft);
          setQuestion(newQuestion(draft));
        }
      }
      const numbered = collected.map(item => ({item, key: verifiedAnswerForDraft(draft, item, text)})).filter((entry): entry is {item: BankQuestion; key: NonNullable<ReturnType<typeof verifiedAnswerForDraft>>} => !!entry.key);
      const unique = new Set(numbered.map(entry => entry.key.number));
      let officialAnswers = 0;
      if (unique.size === numbered.length && numbered.length) {
        for (const entry of numbered) {
          setImportProgress(`Conferindo gabarito oficial: questão ${entry.key.number}...`);
          if (entry.item.number === entry.key.number && entry.item.correctAnswer === entry.key.correctAnswer) {officialAnswers++; continue;}
          const next: BankQuestion = {...entry.item, number: entry.key.number, correctAnswer: entry.key.correctAnswer, observations: `Gabarito final oficial: ${CUIDADOR_KEY_URL}`, warnings: [...new Set([...(entry.item.warnings ?? []), entry.key.warning])], explanation: ''};
          const saved = await saveQuestion(next);
          Object.assign(entry.item, next, {version: saved.version});
          officialAnswers++;
        }
        setDrafts([...collected]);
      }
      await refresh();
      setTab(5);
      setMessage(`${collected.length} questões viraram rascunhos privados. ${officialAnswers ? `${officialAnswers} respostas vinculadas ao gabarito final da prefeitura; questão anulada permanece sem resposta.` : 'Nenhum gabarito foi aplicado automaticamente.'} IA usada: ${[...used].map(name => providerNames[name] ?? name).join(', ') || 'configurada'}. Justificativas ainda exigem verificação antes da publicação.`);
    } catch (e) {
      setError(`${e instanceof Error ? e.message : 'Não foi possível importar o PDF.'}${savedPaper ? ' A prova está salva como rascunho. Use “Retomar importação” para tentar novamente.' : ''}`);
      if (savedPaper) await refresh();
    } finally {setImportProgress(''); setBusy(false);}
  };
  const field = (key: keyof Paper, label: string, required = true) => <TextField key={key} label={label} required={required} size="small" value={paper[key] ?? ''} onChange={e => updatePaper(key, e.target.value)} fullWidth/>;
  const qfield = (key: keyof BankQuestion, label: string, multiline = false) => <TextField key={key} label={label} size="small" value={question[key] ?? ''} onChange={e => updateQuestion(key, e.target.value)} multiline={multiline} minRows={multiline ? 3 : undefined} fullWidth/>;
  const visiblePapers = papers.filter(item => [item.title, item.banca, item.orgao, item.cargo, String(item.year)].some(value => value.toLocaleLowerCase('pt-BR').includes(reviewQuery.trim().toLocaleLowerCase('pt-BR'))));
  return <Container maxWidth="lg" sx={{py: 4}}>
    <Box sx={{mb: 2}}>
      <Typography variant="h4" component="h1" sx={{mb: 1}}>Central do acervo</Typography>
      <Typography color="text.secondary">Abra uma prova para conferir as questões, resolver pendências e publicar.</Typography>
      {stats && <Typography variant="body2" color="text.secondary" sx={{mt: 1}}>{stats.paperDrafts} provas e {stats.questionDrafts} questões em rascunho · {stats.papersPublished} provas e {stats.questionsPublished} questões publicadas</Typography>}
      <Button component={Link} to="/admin" sx={{mt: 1, px: 0}}>Usuários e mensagens</Button>
    </Box><Box sx={{position: 'sticky', top: {xs: 66, md: 76}, zIndex: 10, bgcolor: 'background.default', py: 1, mb: 2, borderBottom: '1px solid', borderColor: 'divider'}}><Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="Seções da central do acervo" sx={{'& .MuiTab-root': {minHeight: 48, borderRadius: 2, mx: .3, px: 2, fontWeight: 700, color: 'text.primary'}, '& .MuiTab-root.Mui-selected': {bgcolor: 'primary.main', color: 'primary.contrastText'}, '& .MuiTabs-indicator': {display: 'none'}}}><Tab value={5} label="Revisar provas" disabled={busy}/><Tab value={0} label="Importar PDF" disabled={busy}/><Tab value={4} label="Fontes" disabled={busy}/><Tab value={1} label="Dados das provas" disabled={busy}/><Tab value={2} label="Editor de questões" disabled={busy}/><Tab value={3} label="Taxonomia" disabled={busy}/></Tabs></Box>{error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}{message && <Alert severity="success" sx={{mb: 2}}>{message}</Alert>}
    {tab === 0 && <Card variant="outlined"><CardContent><Stack gap={2}><Typography variant="h6">Importar uma prova em PDF</Typography><Typography color="text.secondary">1. Escolha o PDF. 2. Confira nome e ano. 3. A IA organiza as questões em rascunhos privados para você revisar.</Typography><Button component="label" variant="outlined" disabled={busy}>{quickPdf ? quickPdf.name : 'Selecionar PDF da prova'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => {const file = e.target.files?.[0] ?? null; setQuickPdf(file); setQuickPaperReady(false); if (file) {setQuickTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ')); const year = file.name.match(/(?:19|20)\d{2}/)?.[0]; setQuickYear(year ? Number(year) : new Date().getFullYear());}}}/></Button><Stack direction={{xs: 'column', sm: 'row'}} gap={2}><TextField label="Nome da prova" value={quickTitle} onChange={e => setQuickTitle(e.target.value)} inputProps={{maxLength: 200}} fullWidth/><TextField label="Ano" type="number" value={quickYear} onChange={e => setQuickYear(Number(e.target.value))} inputProps={{min: 1900, max: new Date().getFullYear() + 1}} sx={{width: {xs: '100%', sm: 160}}}/></Stack><TextField label="Banca (opcional)" value={quickBanca} onChange={e => setQuickBanca(e.target.value)} inputProps={{maxLength: 160}} fullWidth/><Button variant="contained" disabled={busy || quickPaperReady || !quickPdf || !quickTitle.trim() || !Number.isInteger(quickYear) || quickYear < 1900 || quickYear > new Date().getFullYear() + 1} onClick={() => void importPdf()}>{busy ? 'Preparando rascunhos...' : 'Criar rascunhos com IA'}</Button>{importProgress && <Alert severity="info">{importProgress}</Alert>}<Typography variant="body2" color="text.secondary">PDF com texto selecionável, até 20 MB e 250 páginas. Imagens, tabelas, fórmulas e gabaritos exigem conferência. O PDF e as questões ficam privados até sua publicação.</Typography><Typography variant="body2">IA configurada: {aiProviders.length ? aiProviders.map(name => providerNames[name] ?? name).join(' → ') : 'nenhuma detectada'}. A troca de provedor por limite ou falha é automática quando houver mais de uma chave.</Typography>{quickPaperReady && <Stack direction="row" gap={1} flexWrap="wrap"><Button onClick={() => setTab(1)}>Conferir dados da prova</Button><Button variant="contained" onClick={() => {if (reviewPaperId) openReview(reviewPaperId);}}>Revisar a prova e suas questões</Button></Stack>}{drafts.length > 0 && <><Typography fontWeight={700}>{drafts.length} rascunhos para revisar</Typography><Stack gap={1}>{drafts.map((draft, index) => <Button key={draft.id || index} variant="outlined" onClick={() => {setQuestion({...newQuestion(papers.find(p => p.id === draft.paperId)), ...draft}); setTab(2);}}>Revisar questão {index + 1}: {draft.text.slice(0, 70)}</Button>)}</Stack></>}</Stack></CardContent></Card>}
    {tab === 0 && papers.filter(item => item.status === 'draft' && !!item.pdfPath).length > 0 && <Card variant="outlined" sx={{mt: 2}}><CardContent><Typography variant="h6">Retomar uma prova já enviada</Typography><Stack gap={1} sx={{mt: 1}}>{papers.filter(item => item.status === 'draft' && !!item.pdfPath).map(item => <Button key={item.id} variant="outlined" disabled={busy} onClick={() => void importPdf(item)}>Retomar importação: {item.title} ({item.year})</Button>)}</Stack></CardContent></Card>}
    {tab === 2 && <Alert severity="info" sx={{mb: 2}}>Para colar texto manualmente, primeiro selecione uma prova já cadastrada. O botão de IA é liberado com pelo menos 20 caracteres. A importação salva rascunhos; nenhum gabarito é publicado sem sua revisão.{importProgress && ` ${importProgress}`}</Alert>}
    {tab === 1 && <Stack direction={{xs: 'column', md: 'row'}} gap={3} alignItems="flex-start"><Box sx={{flex: 2, width: '100%'}}><Typography variant="h6" gutterBottom>{paper.title || 'Nova prova'}</Typography><Stack gap={1.5}>{field('title','Título') }<TextField label="Ano" type="number" value={paper.year} onChange={e => updatePaper('year', Number(e.target.value))} fullWidth size="small"/>{field('banca','Banca')}{field('concurso','Concurso')}{field('orgao','Órgão')}{field('tipo','Tipo de concurso')}{field('cargo','Cargo ou profissão')}{field('escolaridade','Escolaridade')}<TextField label="Matérias, separadas por vírgula (até 5)" value={paperSubjects ?? paper.materias.join(', ')} onChange={e => setPaperSubjects(e.target.value)} fullWidth size="small"/><TextField label="Fonte original (URL)" value={paper.sourceUrl ?? ''} onChange={e => updatePaper('sourceUrl', e.target.value)} fullWidth size="small"/><TextField label="Atribuição" value={paper.attribution ?? ''} onChange={e => updatePaper('attribution', e.target.value)} fullWidth size="small"/><TextField label="Observações, retificações e versão" value={paper.notes ?? ''} onChange={e => updatePaper('notes', e.target.value)} fullWidth multiline minRows={2} size="small"/><Button component="label" variant="outlined">{pdf ? pdf.name : paper.pdfPath ? 'Substituir PDF da prova' : 'Selecionar PDF da prova'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => {const file = e.target.files?.[0] ?? null; setPdf(file); if (file) updatePaper('rightsConfirmed', false);}}/></Button><Button component="label" variant="outlined">{answerFile ? answerFile.name : 'Selecionar PDF do gabarito (opcional)'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => {const file = e.target.files?.[0] ?? null; setAnswerFile(file); if (file) updatePaper('rightsConfirmed', false);}}/></Button>{paper.answerKeyPath && <Button color="error" onClick={() => updatePaper('answerKeyPath', '')}>Remover gabarito associado</Button>}<Typography variant="body2">Limite: 20 MB por PDF.</Typography><FormControlLabel control={<Checkbox checked={paper.rightsConfirmed === true} onChange={e => updatePaper('rightsConfirmed', e.target.checked)}/>} label="Confirmei o direito de disponibilizar este PDF"/><Stack direction="row" gap={1} flexWrap="wrap"><Button variant="contained" disabled={busy} onClick={() => void saveCurrentPaper(paper.status)}>{paper.status === 'published' ? 'Salvar alterações' : 'Salvar rascunho'}</Button>{paper.status === 'draft' ? <Button disabled={busy} onClick={() => void saveCurrentPaper('published')}>Publicar prova</Button> : <Button disabled={busy} onClick={() => {if (window.confirm('Ocultar esta prova? Questões publicadas impedem a operação.')) void saveCurrentPaper('draft');}}>Ocultar prova</Button>}{papers.some(item => item.id === paper.id) && <Button disabled={busy} onClick={() => openReview(paper.id)}>Revisar questões desta prova</Button>}<Button onClick={() => {setPaper(newPaper()); setPdf(null); setAnswerFile(null);}}>Nova</Button>{paper.pdfPath && <Button color="error" disabled={busy} onClick={() => {if (window.confirm('Excluir esta prova e os PDFs? Questões não arquivadas impedem a exclusão; tentativas antigas são preservadas.')) void run(async () => {await deletePaper(paper.id); setPaper(newPaper());});}}>Excluir</Button>}</Stack></Stack></Box><Box sx={{flex: 1, width: '100%'}}><Typography variant="h6">Provas cadastradas</Typography>{cursors.paperDraft && <Button disabled={busy} onClick={() => void loadMore('paper', 'draft')}>Mais rascunhos</Button>}{cursors.paperPublished && <Button disabled={busy} onClick={() => void loadMore('paper', 'published')}>Mais publicadas</Button>}<Stack gap={1} sx={{mt: 1}}>{papers.map(p => <Card key={p.id}><CardContent><Typography fontWeight={700}>{p.title} ({p.year})</Typography><Typography variant="body2">{p.status} · {p.banca}</Typography><Stack direction="row" gap={1}><Button onClick={() => editPaper(p)} disabled={busy}>Editar dados</Button><Button onClick={() => openReview(p.id)} disabled={busy}>Revisar questões</Button></Stack></CardContent></Card>)}</Stack></Box></Stack>}
    {tab === 2 && <Stack direction={{xs: 'column', md: 'row'}} gap={3} alignItems="flex-start"><Box sx={{flex: 2, width: '100%'}}><TextField select label="Prova de origem" value={question.paperId} onChange={e => {const selected = papers.find(p => p.id === e.target.value); setQuestion({...question, paperId: e.target.value, banca: selected?.banca ?? '', year: selected?.year ?? 0});}} fullWidth sx={{mb: 2}}>{papers.map(p => <MenuItem key={p.id} value={p.id}>{p.title} ({p.year})</MenuItem>)}</TextField><TextField label="Cole aqui o texto bruto de uma ou várias questões" multiline minRows={6} value={raw} onChange={e => setRaw(e.target.value)} fullWidth/>{!question.paperId && <Alert severity="warning" sx={{mt: 1}}>Selecione uma prova de origem na lista acima ou use a aba Importar PDF com IA.</Alert>}<Button sx={{my: 2}} variant="outlined" disabled={busy || !question.paperId || raw.trim().length < 20} onClick={() => void importText()}>Organizar texto com IA</Button>{drafts.length > 0 && <Alert severity="warning" sx={{mb: 2}}>A IA não define o gabarito. Selecione um rascunho, compare com a origem e revise manualmente.</Alert>}<Stack gap={1} sx={{mb: 3}}>{drafts.map((d, i) => <Button key={i} variant="outlined" onClick={() => setQuestion({...newQuestion(papers.find(p => p.id === d.paperId)), ...d})}>Revisar rascunho {i+1}: {d.text.slice(0, 65)}</Button>)}</Stack><Button variant="text" onClick={() => {setQuestion(newQuestion(papers[0])); setManualEditorOpen(true);}}>Criar questão manualmente</Button>
      {(manualEditorOpen || !!question.id) && <><Typography variant="h6">Editor de questão {question.version ? `· versão ${question.version}` : ''}</Typography><Stack gap={1.5} sx={{mt: 2}}><Stack direction={{xs: 'column', md: 'row'}} gap={1.5}>{qfield('sourceText','Texto original copiado',true)}{qfield('text','Enunciado revisado',true)}</Stack>{qfield('contextText','Texto base compartilhado (se houver)',true)}{qfield('number','Número na prova')}<TextField label="Página na prova" type="number" size="small" value={question.page ?? ''} onChange={e => updateQuestion('page', e.target.value ? Number(e.target.value) : undefined)}/><TextField select label="Formato" value={question.format} onChange={e => setQuestion({...question, format: e.target.value as BankQuestion['format'], options: e.target.value === 'true_false' ? ['Certo','Errado'] : ['', '', '', '', ''], correctAnswer: null})}><MenuItem value="multiple">Múltipla escolha</MenuItem><MenuItem value="true_false">Certo ou errado</MenuItem></TextField>{question.options.map((option, i) => <TextField key={i} size="small" label={`Alternativa ${String.fromCharCode(65+i)}`} value={option} disabled={question.format === 'true_false'} onChange={e => updateQuestion('options', question.options.map((x, j) => j === i ? e.target.value : x))}/>)}<TextField select label="Gabarito confirmado" value={question.correctAnswer ?? ''} onChange={e => updateQuestion('correctAnswer', e.target.value === '' ? null : Number(e.target.value))}><MenuItem value="">Não confirmado</MenuItem>{question.options.map((_, i) => <MenuItem key={i} value={i}>{String.fromCharCode(65+i)}</MenuItem>)}</TextField>{qfield('explanation','Explicação revisada',true)}{qfield('subject','Matéria')}{qfield('topic','Assunto')}{qfield('observations','Observações',true)}{qfield('correctionReason','Motivo da correção (se houver)')}<TextField label="Avisos de pendência, separados por linha" multiline minRows={2} value={questionWarnings ?? question.warnings.join('\n')} onChange={e => setQuestionWarnings(e.target.value)}/><FormControlLabel control={<Checkbox checked={question.adapted} onChange={e => updateQuestion('adapted', e.target.checked)}/>} label="Versão adaptada da questão original"/><Stack direction="row" gap={1} flexWrap="wrap"><Button variant="contained" disabled={busy || !question.paperId} onClick={() => void saveCurrentQuestion(question.status)}>{question.status === 'draft' ? 'Salvar rascunho' : 'Salvar alterações'}</Button>{question.status === 'draft' && <Button disabled={busy || !question.paperId} onClick={() => void saveCurrentQuestion('published')}>Publicar após revisão</Button>}{question.status === 'archived' && <Button disabled={busy || !question.paperId} onClick={() => void saveCurrentQuestion('draft')}>Reabrir como rascunho</Button>}<Button onClick={() => setQuestion(newQuestion(papers[0]))}>Nova</Button>{question.id && <Button color="error" disabled={busy} onClick={() => {if (window.confirm('Arquivar esta questão? Tentativas anteriores serão preservadas.')) void run(async () => {await deleteQuestion(question.id); setQuestion(newQuestion());});}}>Arquivar</Button>}</Stack></Stack></>}</Box><Box sx={{flex: 1, width: '100%'}}><Typography variant="h6">Questões cadastradas</Typography>{cursors.questionDraft && <Button disabled={busy} onClick={() => void loadMore('question', 'draft')}>Mais rascunhos</Button>}{cursors.questionPublished && <Button disabled={busy} onClick={() => void loadMore('question', 'published')}>Mais publicadas</Button>}{cursors.questionArchived && <Button disabled={busy} onClick={() => void loadMore('question', 'archived')}>Mais arquivadas</Button>}<Stack gap={1} sx={{mt: 1}}>{questions.map(q => <Card key={q.id}><CardContent><Typography fontWeight={700}>{q.text.slice(0, 90) || '(sem enunciado)'}</Typography><Typography variant="body2">{q.status} · {q.subject} · v{q.version}</Typography><Button onClick={() => setQuestion(q)}>Editar</Button></CardContent></Card>)}</Stack></Box></Stack>}
    {tab === 3 && <Card variant="outlined"><CardContent><Stack gap={2}>
      <Typography component="h2" variant="h6">Grafias preferidas</Typography>
      <Typography color="text.secondary">Informe um valor por linha. As grafias serão aplicadas aos próximos cadastros.</Typography>
      {(Object.keys(taxonomy) as Array<keyof Taxonomy>).map(key => <TextField key={key} label={key} multiline minRows={2} value={taxonomyInput[key] ?? taxonomy[key].join('\n')} onChange={event => setTaxonomyInput(current => ({...current, [key]: event.target.value}))}/>)}
      <Button disabled={busy} variant="contained" sx={{alignSelf: 'flex-start'}} onClick={() => void run(async () => {
        const entries = Object.entries(taxonomy).map(([key, values]) => {
          const input = taxonomyInput[key as keyof Taxonomy];
          return [key, input === undefined ? values : parseList(input, '\n')];
        });
        setTaxonomy(await saveTaxonomy(Object.fromEntries(entries) as Taxonomy));
        setTaxonomyInput({});
        setMessage('Taxonomia salva.');
      })}>Salvar taxonomia</Button>
    </Stack></CardContent></Card>}
    {tab === 4 && <SourceDiscovery onSelect={(selected, candidateId) => {
      if (selected.pdfPath) openReview(selected.id);
      else {
        editPaper(selected);
        setSourceLink(candidateId ? {candidateId, paperId: selected.id} : null);
      }
    }}/>}
    {tab === 5 && (reviewPaperId
      ? <PaperReview key={reviewPaperId} paperId={reviewPaperId} onOpenEditor={editPaper} onChanged={() => void refresh()} onBack={() => setReviewPaperId(null)}/>
      : <Card variant="outlined"><CardContent><Stack gap={1.5}>
        <Typography component="h2" variant="h6">Escolha uma prova para revisar</Typography>
        <TextField label="Filtrar provas carregadas" size="small" value={reviewQuery} onChange={event => setReviewQuery(event.target.value)} placeholder="Título, banca, cargo, órgão ou ano"/>
        {readingCatalog && <Alert severity="info">Carregando provas…</Alert>}
        {!readingCatalog && !visiblePapers.length && <Alert severity="info">{papers.length ? 'Nenhuma prova carregada corresponde ao filtro.' : 'Nenhuma prova carregada. Importe um caderno em PDF ou tente atualizar o acervo.'}</Alert>}
        {visiblePapers.map(item => <Stack key={item.id} direction={{xs: 'column', sm: 'row'}} gap={1} alignItems={{sm: 'center'}} justifyContent="space-between" sx={{borderBottom: 1, borderColor: 'divider', py: 1}}>
          <Box><Typography fontWeight={700}>{item.title} ({item.year >= 1900 ? item.year : 'Ano a confirmar'})</Typography><Typography variant="body2" color="text.secondary">{item.status === 'published' ? 'Publicada' : 'Rascunho'} · {item.banca}</Typography></Box>
          <Button variant="outlined" disabled={busy} onClick={() => openReview(item.id)} aria-label={`Revisar questões de ${item.title}`}>Revisar questões</Button>
        </Stack>)}
        <Stack direction="row" gap={1} flexWrap="wrap">
          {cursors.paperDraft && <Button disabled={busy} onClick={() => void loadMore('paper', 'draft')}>Carregar mais rascunhos</Button>}
          {cursors.paperPublished && <Button disabled={busy} onClick={() => void loadMore('paper', 'published')}>Carregar mais publicadas</Button>}
          {error && <Button disabled={busy} onClick={() => {setError(''); void refresh();}}>Atualizar lista</Button>}
        </Stack>
      </Stack></CardContent></Card>)}
  </Container>;
}










