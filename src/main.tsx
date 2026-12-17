import React from 'react';
import ReactDOM from 'react-dom/client';
import { AudioWorker } from './audio/AudioWorker';
import { OverlayView } from './overlay/OverlayView';
import { ControlCenter } from './panel/ControlCenter';
import './index.css';

function RootRouter() {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === 'overlay') {
    return <OverlayView />;
  }
  if (hash === 'audio-worker') {
    return <AudioWorker />;
  }
  return <ControlCenter />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootRouter />
  </React.StrictMode>,
);
