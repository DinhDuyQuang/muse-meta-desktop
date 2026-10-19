import { createRoot } from 'react-dom/client';
import { App } from './components/App';
import { bootstrap } from './store';
import './styles.css';

void bootstrap();
createRoot(document.getElementById('root')!).render(<App />);
