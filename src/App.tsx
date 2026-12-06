import { SimulationProvider } from './simulacao/SimulationContext';
import { AuthProvider } from './interface/auth/AuthProvider';
import { AuthGate } from './interface/auth/AuthGate';
import { WorldCanvas3D } from './mundo/WorldCanvas3D';
import { WorldHudOverlay } from './interface/hud/WorldHudOverlay';

function AppShell() {
  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-surface text-on-surface">
      <main className="relative w-full h-full">
        <WorldCanvas3D fullScreen hideCornerHud />
      </main>
      <WorldHudOverlay />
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
