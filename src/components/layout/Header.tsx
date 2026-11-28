import { AppBar, Toolbar, Typography, Button, Box, useMediaQuery, IconButton, Drawer, List, ListItem, ListItemText, ListItemButton, Badge } from '@mui/material';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { auth } from '../../services/firebase';
import MenuIcon from '@mui/icons-material/Menu';
import { useTheme } from '@mui/material/styles';

export const Header: React.FC = () => {
  const { user, userData, isAdmin } = useAuth();
  const { unreadCount, adminUnreadCount } = useUnreadMessages();
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('xl'));
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = async () => {
    await auth.signOut();
    void navigate('/');
  }

  const handleDrawerToggle = () => {
    setDrawerOpen(!drawerOpen);
  };

  const menuItems = (
    <>
      <ListItemButton component={Link} to="/" onClick={handleDrawerToggle}>
        <ListItemText primary="Início" />
      </ListItemButton>
      <ListItemButton component={Link} to="/about" onClick={handleDrawerToggle}>
        <ListItemText primary="Sobre" />
      </ListItemButton>
      <ListItemButton component={Link} to="/provas" onClick={handleDrawerToggle}><ListItemText primary="Provas anteriores" /></ListItemButton>
      <ListItemButton component={Link} to="/questoes" onClick={handleDrawerToggle}><ListItemText primary="Banco de questões" /></ListItemButton>
      {user && (
        <>
          <ListItemButton component={Link} to="/dashboard" onClick={handleDrawerToggle}>
            <ListItemText primary="Dashboard" />
          </ListItemButton>
          <ListItemButton component={Link} to="/treinos" onClick={handleDrawerToggle}><ListItemText primary="Meus treinos" /></ListItemButton>
          <ListItemButton component={Link} to="/estudo-inteligente" onClick={handleDrawerToggle}><ListItemText primary="Concurseiro Inteligente" /></ListItemButton>
          <ListItemButton component={Link} to="/suporte" onClick={handleDrawerToggle}>
            <ListItemText primary={
              <Badge badgeContent={unreadCount} color="error" sx={{ '& .MuiBadge-badge': { right: -15, top: 10 } }}>
                Suporte
              </Badge>
            } />
          </ListItemButton>
          {isAdmin && (
            <ListItemButton component={Link} to="/admin/acervo" onClick={handleDrawerToggle}><ListItemText primary="Gerenciar acervo" /></ListItemButton>
          )}
          {isAdmin && (
            <ListItemButton component={Link} to="/admin" onClick={handleDrawerToggle}>
              <ListItemText primary={
                <Badge badgeContent={adminUnreadCount} color="error" sx={{ '& .MuiBadge-badge': { right: -15, top: 10 } }}>
                  Painel Admin
                </Badge>
              } />
            </ListItemButton>
          )}
        </>
      )}
      <ListItemButton component={Link} to="/criar-simulado" onClick={handleDrawerToggle}>
        <ListItemText primary="Criar Simulado" />
      </ListItemButton>
      {user ? (
        <>
          <ListItem>
            <ListItemText primary={userData?.socialName || user.email} />
          </ListItem>
          <ListItemButton onClick={() => { void handleLogout(); handleDrawerToggle(); }}>
            <ListItemText primary="Sair" />
          </ListItemButton>
        </>
      ) : (
        <ListItemButton component={Link} to="/login" onClick={handleDrawerToggle}>
          <ListItemText primary="Login" />
        </ListItemButton>
      )}
    </>
  );

  return (
    <AppBar position="static">
      <Toolbar>
        <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
          <Link to="/" style={{ textDecoration: 'none', color: 'inherit' }}>
            Concurseiro
          </Link>
        </Typography>
        {isMobile ? (
          <>
            <IconButton
              color="inherit"
              aria-label="Abrir menu"
              edge="start"
              onClick={handleDrawerToggle}
            >
              <MenuIcon />
            </IconButton>
            <Drawer
              anchor="right"
              open={drawerOpen}
              onClose={handleDrawerToggle}
            >
              <Box
                sx={{ width: 250 }}
                component="nav"
                aria-label="Menu principal"
              >
                <List>
                  {menuItems}
                </List>
              </Box>
            </Drawer>
          </>
        ) : (
          <Box>
            <Button color="inherit" component={Link} to="/">
              Início
            </Button>
            <Button color="inherit" component={Link} to="/about">
              Sobre
            </Button>
            <Button color="inherit" component={Link} to="/provas">Provas</Button>
            <Button color="inherit" component={Link} to="/questoes">Questões</Button>
            {user && (
              <>
                <Button color="inherit" component={Link} to="/dashboard">
                  Dashboard
                </Button>
                <Button color="inherit" component={Link} to="/treinos">Meus treinos</Button>
                <Button color="inherit" component={Link} to="/estudo-inteligente">Estudo Inteligente</Button>
                <Button color="inherit" component={Link} to="/suporte">
                  <Badge badgeContent={unreadCount} color="error">
                    Suporte
                  </Badge>
                </Button>
                {isAdmin && (
                  <Button color="inherit" component={Link} to="/admin/acervo">Acervo Admin</Button>
                )}
                {isAdmin && (
                  <Button color="inherit" component={Link} to="/admin">
                    <Badge badgeContent={adminUnreadCount} color="error">
                      Admin
                    </Badge>
                  </Button>
                )}
              </>
            )}
            <Button color="inherit" component={Link} to="/criar-simulado">
              Criar Simulado
            </Button>
            {user ? (
              <>
                <Typography component="span" sx={{ mx: 1, fontSize: 14 }}>{userData?.socialName || user.email}</Typography>
                <Button color="inherit" onClick={() => void handleLogout()}>
                  Sair
                </Button>
              </>
            ) : (
              <Button color="inherit" component={Link} to="/login">
                Login
              </Button>
            )}
          </Box>
        )}
      </Toolbar>
    </AppBar>
  );
};
