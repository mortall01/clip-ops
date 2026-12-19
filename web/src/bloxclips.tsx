import { createRoot } from 'react-dom/client';
import '../../design/tokens.css';
import '../../design/app.css';
import '../../design/bloxclips.css';
import { Blox } from './Blox.tsx';

let saved: string | undefined; try { saved = localStorage.clipTheme; } catch { /* private window */ }
document.documentElement.dataset.theme = saved ?? 'dark';
createRoot(document.getElementById('root')!).render(<Blox />);
