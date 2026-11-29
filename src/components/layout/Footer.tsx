import {Box, Container, Link, Stack, Typography} from '@mui/material';
import {Link as RouterLink} from 'react-router-dom';

const Footer = () => <Box component="footer" sx={{mt: 'auto', bgcolor: '#102f40', color: '#dce9ec', py: 5}}><Container maxWidth="xl"><Stack direction={{xs: 'column', md: 'row'}} justifyContent="space-between" gap={4}>
  <Box><Typography variant="h6" sx={{fontWeight: 850, color: 'white'}}>Concurseiro</Typography><Typography variant="body2" sx={{mt: 1, maxWidth: 380}}>Questões de provas, treinos direcionados e IA como apoio ao estudo.</Typography></Box>
  <Stack direction="row" flexWrap="wrap" gap={{xs: 2, md: 3}} alignItems="flex-start"><Link component={RouterLink} to="/questoes" color="inherit" underline="hover">Questões</Link><Link component={RouterLink} to="/provas" color="inherit" underline="hover">Provas</Link><Link component={RouterLink} to="/about" color="inherit" underline="hover">Sobre</Link><Link component={RouterLink} to="/suporte" color="inherit" underline="hover">Suporte</Link></Stack>
</Stack><Typography variant="body2" sx={{borderTop: '1px solid #325064', mt: 4, pt: 3, color: '#a9c0c9'}}>© {new Date().getFullYear()} Concurseiro. Questões geradas por IA são identificadas separadamente das provas reais.</Typography></Container></Box>;

export default Footer;
