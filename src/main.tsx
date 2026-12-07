import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { applyNeonThemeToDom, getStoredNeonTheme } from './utils/neonTheme';

// Apply saved neon accent immediately before first paint to prevent theme flash
applyNeonThemeToDom(getStoredNeonTheme());

createRoot(document.getElementById('root')!).render(<App />);
