import { useState } from 'react';
import type { AppTabId } from './types/navigation';
import { SimulationProvider } from './simulacao/SimulationContext';
import { AppHeader } from './interface/layout/AppHeader';
import { MobileBottomNav } from './interface/layout/MobileBottomNav';
import { WorldFooterBar } from './interface/layout/WorldFooterBar';
import { MundoView } from './interface/views/MundoView';
import { DiarioView } from './interface/views/DiarioView';
import { MemoriaView } from './interface/views/MemoriaView';
import { DescobertasView } from './interface/views/DescobertasView';
import { BibliotecaView } from './interface/views/BibliotecaView';
import { ConversarView } from './interface/views/ConversarView';

function AppShell() {
  const [activeTab, setActiveTab] = useState<AppTabId>('mundo');

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <AppHeader activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="w-full pt-16 bg-surface flex-1">
        {activeTab === 'mundo' && <MundoView onNavigateTab={setActiveTab} />}
        {activeTab === 'diario' && <DiarioView />}
        {activeTab === 'memoria' && <MemoriaView />}
        {activeTab === 'descobertas' && <DescobertasView />}
        {activeTab === 'biblioteca' && <BibliotecaView />}
        {activeTab === 'conversar' && <ConversarView />}
      </main>

      {activeTab === 'mundo' && <WorldFooterBar />}
      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export function App() {
  return (
    <SimulationProvider>
      <AppShell />
    </SimulationProvider>
  );
}

export default App;
