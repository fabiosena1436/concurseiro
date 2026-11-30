import {useState} from 'react';
import {AppBar, Badge, Box, Button, Container, Divider, Drawer, IconButton, List, ListItemButton, ListItemText, Stack, Toolbar, Typography, useMediaQuery} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import {useTheme} from '@mui/material/styles';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {useAuth} from '../../hooks/useAuth';
import {useUnreadMessages} from '../../hooks/useUnreadMessages';
import {auth} from '../../services/firebase';

const primaryLinks = [{label: 'Questões', to: '/questoes'}, {label: 'Provas', to: '/provas'}];

export const Header = () => {
  const {user, userData, isAdmin} = useAuth();
  const {unreadCount, adminUnreadCount} = useUnreadMessages();
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const close = () => setDrawerOpen(false);
  const logout = async () => {close(); await auth.signOut(); void navigate('/');};
  const active = (to: string) => location.pathname === to || (to !== '/' && location.pathname.startsWith(`${to}/`));
  const navButton = (label: string, to: string) => <Button key={to} component={Link} to={to} color="inherit" aria-current={active(to) ? 'page' : undefined} sx={{color: active(to) ? 'primary.dark' : 'text.primary', borderBottom: active(to) ? '2px solid' : '2px solid transparent', borderColor: active(to) ? 'primary.main' : 'transparent', borderRadius: 0, px: 1.5}}>{label}</Button>;

  return <AppBar position="sticky" color="transparent" elevation={0} sx={{bgcolor: '#fff', borderBottom: '1px solid #dce7e9', zIndex: theme.zIndex.drawer + 1}}><Container maxWidth="xl"><Toolbar disableGutters sx={{minHeight: {xs: 66, md: 76}, gap: 2}}>
    <Stack component={Link} to="/" direction="row" alignItems="center" gap={1.2} sx={{textDecoration: 'none', color: 'text.primary', flexShrink: 0}}><Box sx={{width: 37, height: 37, borderRadius: 2, bgcolor: 'primary.main', color: 'white', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 20}}>C</Box><Box><Typography sx={{fontWeight: 850, letterSpacing: '-.03em', lineHeight: 1.1, fontSize: '1.2rem'}}>Concurseiro</Typography><Typography variant="caption" sx={{color: 'text.secondary', lineHeight: 1}}>Estudo com direção</Typography></Box></Stack>
    {!mobile && <Stack component="nav" aria-label="Navegação principal" direction="row" gap={1} sx={{ml: 4, flexGrow: 1}}>{primaryLinks.map(item => navButton(item.label, item.to))}{navButton('Simulados', '/criar-simulado')}{user && navButton('Estudo com IA', '/estudo-inteligente')}{user && navButton('Meus treinos', '/treinos')}</Stack>}
    {!mobile && <Stack direction="row" gap={1} alignItems="center" sx={{ml: 'auto'}}>{isAdmin && <Button component={Link} to="/admin/acervo" variant={active('/admin/acervo') ? 'contained' : 'outlined'} aria-current={active('/admin/acervo') ? 'page' : undefined} size="small">Administrar</Button>}{user ? <><Button component={Link} to="/dashboard" color="inherit" aria-current={active('/dashboard') ? 'page' : undefined} sx={{color: active('/dashboard') ? 'primary.dark' : 'text.primary', fontWeight: active('/dashboard') ? 800 : 500}}>Meu painel</Button><Button onClick={() => void logout()} color="inherit" sx={{color: 'text.secondary'}}>Sair</Button></> : <><Button component={Link} to="/login" color="inherit" sx={{color: 'text.primary'}}>Entrar</Button><Button component={Link} to="/signup" variant="contained">Criar conta</Button></>}</Stack>}
    {mobile && <IconButton aria-label="Abrir menu" onClick={() => setDrawerOpen(true)} sx={{ml: 'auto'}}><MenuIcon/></IconButton>}
    <Drawer anchor="right" open={drawerOpen} onClose={close} slotProps={{paper: {sx: {width: 'min(86vw, 330px)', pt: 9}}}}><Box component="nav" aria-label="Menu principal"><List>
      {[{label: 'Início', to: '/'}, ...primaryLinks, {label: 'Simulados', to: '/criar-simulado'}, ...(user ? [{label: 'Estudo com IA', to: '/estudo-inteligente'}, {label: 'Meus treinos', to: '/treinos'}, {label: 'Meu painel', to: '/dashboard'}] : [])].map(item => <ListItemButton key={item.to} component={Link} to={item.to} onClick={close} selected={active(item.to)}><ListItemText primary={item.label}/></ListItemButton>)}
      {user && <ListItemButton component={Link} to="/suporte" onClick={close}><ListItemText primary={<Badge badgeContent={unreadCount} color="error">Suporte</Badge>}/></ListItemButton>}
      {isAdmin && <><Divider sx={{my: 1}}/><ListItemButton component={Link} to="/admin/acervo" onClick={close} selected={active('/admin/acervo')}><ListItemText primary="Gerenciar acervo"/></ListItemButton><ListItemButton component={Link} to="/admin" onClick={close} selected={location.pathname === '/admin'}><ListItemText primary={<Badge badgeContent={adminUnreadCount} color="error">Painel administrativo</Badge>}/></ListItemButton></>}
      <Divider sx={{my: 1}}/>{user ? <><Typography variant="body2" color="text.secondary" sx={{px: 2, py: 1}}>{userData?.socialName || user.email}</Typography><ListItemButton onClick={() => void logout()}><ListItemText primary="Sair"/></ListItemButton></> : <><ListItemButton component={Link} to="/login" onClick={close}><ListItemText primary="Entrar"/></ListItemButton><ListItemButton component={Link} to="/signup" onClick={close}><ListItemText primary="Criar conta"/></ListItemButton></>}
    </List></Box></Drawer>
  </Toolbar></Container></AppBar>;
};
