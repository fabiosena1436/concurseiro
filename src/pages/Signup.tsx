import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth, db } from '../services/firebase';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, runTransaction } from 'firebase/firestore';
import { useAuth } from '../hooks/useAuth';
import { Loader } from '../components/common/Loader';
import { Alert, Container, Box, Typography, TextField, Button, Link as MuiLink } from '@mui/material';
import { postAuthPath } from '../utils/postAuthPath';

export const Signup: React.FC = () => {
    const navigate = useNavigate();
    const destination = postAuthPath(useLocation().state);
    const { user, userData, loading } = useAuth();
    const [name, setName] = useState('');
    const [socialName, setSocialName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const needsProfile = Boolean(user && !userData);

    React.useEffect(() => {
        if (!loading && user && userData && !isSubmitting) {
            void navigate(destination, {replace: true});
        }
    }, [user, userData, loading, navigate, destination, isSubmitting]);

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!auth.currentUser && password !== confirmPassword) {
            setError("As senhas não coincidem.");
            return;
        }
        setIsSubmitting(true);
        setError(null);
        try {
            const firebaseUser = auth.currentUser ?? (await createUserWithEmailAndPassword(auth, email, password)).user;
            const profile = doc(db, 'users', firebaseUser.uid);
            await runTransaction(db, async transaction => {
                const existing = await transaction.get(profile);
                if (existing.exists()) return;
                transaction.set(profile, {
                    uid: firebaseUser.uid,
                    name,
                    socialName,
                    phone,
                    email: firebaseUser.email,
                    generationCount: 0,
                    isUnlocked: false,
                });
            });
            void navigate(destination, {replace: true});
        } catch (err: unknown) {
            if (auth.currentUser) {
                setError('A conta foi criada. O perfil ainda precisa ser salvo. Tente novamente.');
            } else if (typeof err === 'object' && err !== null && 'code' in err) {
                const firebaseError = err as { code: string };
                if (firebaseError.code === 'auth/email-already-in-use') {
                    setError("Este e-mail já está em uso.");
                } else if (firebaseError.code === 'auth/weak-password') {
                    setError("A senha deve ter pelo menos 6 caracteres.");
                } else {
                    setError("Ocorreu um erro ao criar a conta.");
                }
            } else {
                setError("Ocorreu um erro ao criar a conta.");
            }
            console.error(err);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (loading) {
        return <Loader>Carregando...</Loader>;
    }

    return (
        <Container component="main" maxWidth="xs">
            <Box
                sx={{
                    marginTop: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                }}
            >
                <Typography component="h1" variant="h5">
                    {needsProfile ? 'Completar perfil' : 'Criar Conta'}
                </Typography>
                {needsProfile && <Alert severity="info" sx={{mt: 2}}>Preencha os dados do perfil para concluir seu cadastro.</Alert>}
                <Box component="form" onSubmit={(e) => void handleSignup(e)} sx={{ mt: 1 }}>
                    <TextField
                        margin="normal"
                        required
                        fullWidth
                        id="name"
                        label="Nome Completo"
                        name="name"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                    <TextField
                        margin="normal"
                        required
                        fullWidth
                        id="socialName"
                        label="Nome Social"
                        name="socialName"
                        autoComplete="nickname"
                        value={socialName}
                        onChange={(e) => setSocialName(e.target.value)}
                    />
                    <TextField
                        margin="normal"
                        required
                        fullWidth
                        id="phone"
                        label="Telefone"
                        name="phone"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                    />
                    {!needsProfile && <><TextField
                        margin="normal"
                        required
                        fullWidth
                        id="email"
                        label="Seu e-mail"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                    />
                    <TextField
                        margin="normal"
                        required
                        fullWidth
                        name="password"
                        label="Sua senha"
                        type="password"
                        id="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <TextField
                        margin="normal"
                        required
                        fullWidth
                        name="confirmPassword"
                        label="Confirme sua senha"
                        type="password"
                        id="confirmPassword"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                    /></>}
                    {error && (
                        <Typography color="error" align="center">
                            {error}
                        </Typography>
                    )}
                    <Button
                        type="submit"
                        fullWidth
                        variant="contained"
                        sx={{ mt: 3, mb: 2 }}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? 'Salvando...' : needsProfile ? 'Salvar perfil' : 'Criar Conta'}
                    </Button>
                    <Typography align="center">
                        Já tem uma conta?{' '}
                        <MuiLink component={Link} to="/login" state={{returnTo: destination}} variant="body2">
                            Faça login
                        </MuiLink>
                    </Typography>
                </Box>
            </Box>
        </Container>
    );
};
