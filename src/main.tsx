import React from 'react';
import ReactDOM from 'react-dom/client';

import { App } from './App';
import { SessionProvider } from './context/SessionContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { installNavigation } from './ui/navigation';
import { ToastProvider } from './ui/common';
import './tokens.css';
import './theme.css';
import './workspace.css';
import './shell.css';
import './studio.css';
import './ui/kit.css';

installNavigation();

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>
  <ToastProvider>
    <SessionProvider>
      <WorkspaceProvider>
        <App />
      </WorkspaceProvider>
    </SessionProvider>
  </ToastProvider>
</React.StrictMode>);
