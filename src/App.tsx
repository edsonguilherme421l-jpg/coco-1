import { useState } from 'react';
import type { AppTabId } from './types/navigation';
import { SimulationProvider } from './simulacao/SimulationContext';
import { AppHeader } from './interface/layout/AppHeader';
import { MobileBottomNav } from './interface/layout/MobileBottomNav';
import { AuthProvider } from './interface/auth/AuthProvider';
import { AuthGate } from './interface/auth/AuthGate';
import { MundoView } from './interface/views/MundoView';
import { DiarioView } from './interface/views/DiarioView';
import { MemoriaView } from './interface/views/MemoriaView';
import { DescobertasView } from './interface/views/DescobertasView';
import { BibliotecaView } from './interface/views/BibliotecaView';
import { ConversarView } from './interface/views/ConversarView';

function AppShell() {
  const [activeTab, setActiveTab] = useState<AppTabId>('mundo');
  const isMundo = activeTab === 'mundo';

  return (
    <div
      className={`flex flex-col bg-surface text-on-surface ${
        isMundo ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}
    >
      <AppHeader activeTab={activeTab} onSelectTab={setActiveTab} />

      <main
        className={`w-full pt-12 lg:pt-14 bg-surface flex-1 ${
          isMundo ? 'min-h-0 flex flex-col pb-13 lg:pb-0' : ''
        }`}
      >
        {activeTab === 'mundo' && <MundoView onNavigateTab={setActiveTab} />}
        {activeTab === 'diario' && <DiarioView />}
        {activeTab === 'memoria' && <MemoriaView />}
        {activeTab === 'descobertas' && <DescobertasView />}
        {activeTab === 'biblioteca' && <BibliotecaView />}
        {activeTab === 'conversar' && <ConversarView />}
      </main>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AuthGate>
        <SimulationProvider>
          <AppShell />
        </SimulationProvider>
      </AuthGate>
    </AuthProvider>
  );
}

export default App;
