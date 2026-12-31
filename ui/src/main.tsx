import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfiguredApp } from './ConfiguredApp';
import { readEntry } from './live';
import './style.css';
const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
const entry=readEntry(navigation?.type);
createRoot(document.getElementById('root')!).render(<StrictMode><ConfiguredApp entry={entry}/></StrictMode>);
