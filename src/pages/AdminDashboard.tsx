import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Container, Typography, Box, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Button, Switch, CircularProgress, Alert, Tabs, Tab, TextField, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions, IconButton, FormControl, InputLabel, Select, MenuItem } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { getAllUsers, toggleUserUnlockStatus, getAllMessages, replySupportMessage, markMessageAsReadByAdmin, deleteSupportMessage } from '../services/firestoreService';
import { deleteUserAccount } from '../services/adminService';
import { getAiSettings, selectAiProvider, type AiProvider, type AiSettings } from '../services/aiAdminService';
import type { UserProfile } from '../types/user';
import type { SupportMessage } from '../types/message';

// Interface to flatten legacy replies into our new single-message format
interface ChatBubble {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  text: string;
  isSenderAdmin: boolean;
  createdAt: Date;
  isLegacyReply?: boolean;
}

export const AdminDashboard: React.FC = () => {
  const [tabIndex, setTabIndex] = useState(0);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettings | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [replyText, setReplyText] = useState<{ [key: string]: string }>({});
  const [expandedThreads, setExpandedThreads] = useState<{ [key: string]: boolean }>({});
  
  // Dialog State
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {}
  });

  const handleCloseConfirm = () => setConfirmDialog(prev => ({ ...prev, open: false }));

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [fetchedUsers, fetchedMessages] = await Promise.all([
        getAllUsers(),
        getAllMessages()
      ]);
      setUsers(fetchedUsers);
      setMessages(fetchedMessages);
    } catch (err) {
      console.error(err);
      setError("Erro ao carregar dados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void getAiSettings().then(settings => { if (active) setAiSettings(settings); }).catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Erro ao consultar a IA.');
      });
    };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  const handleAiChange = async (provider: AiProvider) => {
    setAiBusy(true);
    setError(null);
    try {
      setAiSettings(await selectAiProvider(provider));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao trocar a IA.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleToggleUnlock = async (uid: string, currentStatus: boolean) => {
    try {
      await toggleUserUnlockStatus(uid, !currentStatus);
      setUsers(users.map(u => u.uid === uid ? { ...u, isUnlocked: !currentStatus } : u));
    } catch (err) {
      console.error(err);
      setError("Erro ao alterar status.");
    }
  };

  const openThread = async (userId: string, expanded: boolean) => {
    setExpandedThreads(current => ({...current, [userId]: !expanded}));
    if (expanded) return;
    const unread = messages.flatMap(item => item.userId === userId && item.id && !item.isReadByAdmin ? [item.id] : []);
    const results = await Promise.allSettled(unread.map(markMessageAsReadByAdmin));
    const confirmed = new Set(unread.filter((_, index) => results[index].status === 'fulfilled'));
    if (confirmed.size) setMessages(current => current.map(item => item.id && confirmed.has(item.id) ? {...item, isReadByAdmin: true} : item));
    if (confirmed.size !== unread.length) setError('Algumas mensagens desta conversa não puderam ser marcadas como lidas.');
  };

  const handleDeleteUser = (uid: string) => {
    setConfirmDialog({
      open: true,
      title: 'Excluir conta',
      message: 'Esta ação remove o login e o perfil. Treinos, resultados e mensagens estão em outros registros e podem continuar armazenados.',
      onConfirm: () => { void (async () => {
        handleCloseConfirm();
        try {
          setLoading(true);
          await deleteUserAccount(uid);
          await fetchData();
        } catch (err: unknown) {
          console.error(err);
          setError(err instanceof Error ? err.message : "Erro ao deletar usuário.");
          setLoading(false);
        }
      })(); }
    });
  };

  const handleReply = async (userId: string, userEmail: string, userName: string) => {
    const text = replyText[userId];
    if (!text || !text.trim()) return;
    try {
      await replySupportMessage(userId, userEmail, userName, text);
      setReplyText(prev => ({ ...prev, [userId]: '' }));
      await fetchData();
    } catch (err) {
      console.error(err);
      setError("Erro ao responder mensagem.");
    }
  };

  const handleDeleteSingleMessage = async (messageId: string, isLegacyReply?: boolean) => {
    try {
      if (isLegacyReply) {
        // If it's a legacy reply, we can't easily delete just the reply without updating the doc, 
        // but since we are migrating, we can just warn or ignore. To keep it simple, we delete the whole doc.
        await deleteSupportMessage(messageId.replace('-reply', ''));
      } else {
        await deleteSupportMessage(messageId);
      }
      await fetchData();
    } catch (err) {
      console.error(err);
      setError("Erro ao excluir mensagem.");
    }
  };

  const deleteConversation = async (userId: string) => {
    try {
      setLoading(true);
      const userMsgs = messages.filter(m => m.userId === userId);
      await Promise.all(userMsgs.map(m => m.id ? deleteSupportMessage(m.id) : Promise.resolve()));
      await fetchData();
    } catch (err) {
      console.error(err);
      setError("Erro ao excluir conversa.");
      setLoading(false);
    }
  };

  const handleDeleteConversation = (userId: string) => {
    setConfirmDialog({
      open: true,
      title: 'Apagar conversa',
      message: 'Todas as mensagens desta conversa serão apagadas. Esta ação não pode ser desfeita.',
      onConfirm: () => { handleCloseConfirm(); void deleteConversation(userId); },
    });
  };

  // Process and group all messages by user, flattening legacy replies
  const threads: Record<string, ChatBubble[]> = {};
  
  messages.forEach(msg => {
    if (!threads[msg.userId]) {
      threads[msg.userId] = [];
    }
    
    // Add the main message
    threads[msg.userId].push({
      id: msg.id || Math.random().toString(),
      userId: msg.userId,
      userEmail: msg.userEmail,
      userName: msg.userName,
      text: msg.text,
      isSenderAdmin: msg.sender === 'admin',
      createdAt: msg.createdAt,
    });
    
    // Add legacy reply if it exists
    if (msg.reply && msg.sender !== 'admin') {
      threads[msg.userId].push({
        id: (msg.id || Math.random().toString()) + '-reply',
        userId: msg.userId,
        userEmail: msg.userEmail,
        userName: msg.userName,
        text: msg.reply,
        isSenderAdmin: true,
        createdAt: msg.repliedAt || msg.createdAt,
        isLegacyReply: true,
      });
    }
  });

  // Sort bubbles in each thread chronologically
  Object.keys(threads).forEach(userId => {
    threads[userId].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  });

  if (loading) {
    return (
      <Container sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
        <CircularProgress />
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" gutterBottom>
        Painel Administrativo
      </Typography>
      
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {aiSettings?.quotaAlert && <Alert severity="warning" sx={{ mb: 2 }}>
        A API {aiSettings.quotaAlert.provider} atingiu a cota em {aiSettings.quotaAlert.detectedAt ? new Date(aiSettings.quotaAlert.detectedAt).toLocaleString('pt-BR') : 'uma geração recente'}. Selecione outra IA configurada na aba IA.
      </Alert>}

      <Tabs value={tabIndex} onChange={(_, newValue) => setTabIndex(newValue as number)} sx={{ mb: 3 }}>
        <Tab label="Usuários" />
        <Tab label="Mensagens" />
        <Tab label="IA do simulador" />
      </Tabs>
      <Button component={Link} to="/admin/acervo" sx={{mb: 2}}>Central do acervo</Button>

      {tabIndex === 0 && (
        <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Nome</TableCell>
                <TableCell>E-mail</TableCell>
                <TableCell>Telefone</TableCell>
                <TableCell align="center">Gerações do simulador legado</TableCell>
                <TableCell align="center">Desbloqueio manual</TableCell>
                <TableCell align="center">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.uid}>
                  <TableCell>{user.name || '-'}</TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>{user.phone || '-'}</TableCell>
                  <TableCell align="center">{user.generationCount || 0}</TableCell>
                  <TableCell align="center">
                    <Switch
                      checked={!!user.isUnlocked}
                      onChange={() => void handleToggleUnlock(user.uid, !!user.isUnlocked)}
                      color="primary"
                      inputProps={{ 'aria-label': `Desbloquear ${user.name || user.email}` }}
                    />
                  </TableCell>
                  <TableCell align="center">
                    <Button 
                      variant="outlined" 
                      color="error" 
                      size="small"
                      onClick={() => void handleDeleteUser(user.uid)}
                    >
                      Excluir
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center">Nenhum usuário encontrado.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {tabIndex === 2 && (
        <Paper sx={{ p: 3, maxWidth: 680 }}>
          <Typography variant="h6" gutterBottom>Provedor do simulador legado</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            A troca é manual. Quando a API ativa responder que a cota acabou, o aviso aparece aqui; a geração do estudante é devolvida.
          </Typography>
          {aiSettings ? <FormControl fullWidth>
            <InputLabel id="ai-provider-label">IA ativa</InputLabel>
            <Select labelId="ai-provider-label" label="IA ativa" value={aiSettings.activeProvider} disabled={aiBusy} onChange={event => { void handleAiChange(event.target.value as AiProvider); }}>
              <MenuItem value="gemini" disabled={!aiSettings.configured.gemini}>Gemini {aiSettings.configured.gemini ? '' : '(sem chave)'}</MenuItem>
              <MenuItem value="groq" disabled={!aiSettings.configured.groq}>Groq {aiSettings.configured.groq ? '' : '(sem chave)'}</MenuItem>
              <MenuItem value="openrouter" disabled={!aiSettings.configured.openrouter}>OpenRouter Free {aiSettings.configured.openrouter ? '' : '(sem chave)'}</MenuItem>
            </Select>
          </FormControl> : <CircularProgress size={24} />}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Cadastre as chaves no ambiente das Cloud Functions. Elas não são exibidas neste painel.
          </Typography>
        </Paper>
      )}

      {tabIndex === 1 && (
        <Box>
          {Object.keys(threads).length === 0 ? (
            <Typography>Nenhuma mensagem.</Typography>
          ) : (
            Object.values(threads).map((thread) => {
              if (thread.length === 0) return null;
              const latestMsg = thread[thread.length - 1];
              const isExpanded = expandedThreads[latestMsg.userId] || false;
              
              const unreadCount = messages.filter(item => item.userId === latestMsg.userId && !item.isReadByAdmin).length;

              return (
                <Paper key={latestMsg.userId} sx={{ mb: 4, bgcolor: '#f8f9fa', overflow: 'hidden' }}>
                  <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, bgcolor: isExpanded ? 'primary.light' : 'transparent' }}>
                    <Box>
                      <Typography variant="h6">
                        {latestMsg.userName} ({latestMsg.userEmail})
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Última interação: {latestMsg.createdAt.toLocaleDateString()} às {latestMsg.createdAt.toLocaleTimeString()}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                      <Button onClick={() => void openThread(latestMsg.userId, isExpanded)} aria-expanded={isExpanded} aria-controls={`thread-${latestMsg.userId}`}>
                        {isExpanded ? 'Minimizar' : unreadCount ? `Abrir (${unreadCount} não lidas)` : 'Abrir'}
                      </Button>
                      <Button variant="outlined" color="error" size="small" onClick={() => handleDeleteConversation(latestMsg.userId)}>
                        Apagar Conversa
                      </Button>
                    </Box>
                  </Box>
                  
                  {isExpanded && (
                    <Box id={`thread-${latestMsg.userId}`} sx={{ p: 2, pt: 0 }}>
                      <Box sx={{ maxHeight: 400, overflowY: 'auto', p: 1, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#ffffff', border: '1px solid #e0e0e0', borderRadius: 1, mb: 2, mt: 2 }}>
                        {thread.map((bubble) => (
                          <Box 
                            key={bubble.id} 
                            sx={{ 
                              alignSelf: bubble.isSenderAdmin ? 'flex-end' : 'flex-start', 
                              bgcolor: bubble.isSenderAdmin ? '#e3f2fd' : '#dcf8c6', 
                              p: 1.5, 
                              borderRadius: 2, 
                              maxWidth: '80%', 
                              boxShadow: 1,
                              position: 'relative',
                              '&:hover .delete-btn': { opacity: 1 }
                            }}
                          >
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
                                {bubble.createdAt.toLocaleString()}
                              </Typography>
                              <IconButton 
                                className="delete-btn"
                                size="small" 
                                color="error" 
                                sx={{ padding: 0, ml: 1 }}
                                onClick={() => void handleDeleteSingleMessage(bubble.id, bubble.isLegacyReply)}
                                aria-label="Apagar mensagem"
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Box>
                            <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>
                              {bubble.text}
                            </Typography>
                          </Box>
                        ))}
                      </Box>
                      
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <TextField
                          size="small"
                          fullWidth
                          placeholder="Enviar resposta..."
                          value={replyText[latestMsg.userId] || ''}
                          onChange={(e) => setReplyText({ ...replyText, [latestMsg.userId]: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleReply(latestMsg.userId, latestMsg.userEmail, latestMsg.userName);
                            }
                          }}
                        />
                        <Button variant="contained" onClick={() => void handleReply(latestMsg.userId, latestMsg.userEmail, latestMsg.userName)}>
                          Responder
                        </Button>
                      </Box>
                    </Box>
                  )}
                </Paper>
              );
            })
          )}
        </Box>
      )}
      <Dialog
        open={confirmDialog.open}
        onClose={handleCloseConfirm}
      >
        <DialogTitle>{confirmDialog.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirmDialog.message}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseConfirm} color="primary">
            Cancelar
          </Button>
          <Button onClick={confirmDialog.onConfirm} color="error" variant="contained">
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};
