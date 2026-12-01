import { useState } from 'react';
import { APP_TABS, type AppTabId } from '../../types/navigation';

interface MobileBottomNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
}: MobileBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryTabs = APP_TABS.filter((tab) => tab.availableInMobilePrimaryBar);
  const secondaryTabs = APP_TABS.filter(
    (tab) => !tab.availableInMobilePrimaryBar,
  );
  const isSecondaryActive = secondaryTabs.some((tab) => tab.id === activeTab);

  const handleSelect = (tabId: AppTabId) => {
    setMoreOpen(false);
    onSelectTab(tabId);
  };

  return (
    <>
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-inverse-surface/35 backdrop-blur-[2px]"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="absolute bottom-20 right-3 left-3 bg-surface-container-lowest rounded-2xl p-3 shadow-xl border border-outline-variant/40 flex flex-col gap-2"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1 pb-1 border-b border-surface-container-high">
              <span className="font-label-sm text-label-sm text-secondary uppercase tracking-wider">
                Mais Áreas de Exploração
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="text-on-surface-variant"
                aria-label="Fechar menu"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {secondaryTabs.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelect(tab.id)}
                    className={`p-3 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      isActive
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {tab.mobileIcon}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-label-md text-label-md truncate">
                        {tab.label}
                      </span>
                      <span className="font-body-sm text-[11px] opacity-80 truncate">
                        {tab.desktopDescription}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navegação inferior mobile"
        className="lg:hidden fixed bottom-0 w-full z-50 pb-safe bg-surface/90 backdrop-blur-xl shadow-[0_-2px_12px_rgba(0,0,0,0.05)]"
      >
        <div className="h-16 px-space-xs flex items-center justify-around">
          {primaryTabs.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleSelect(tab.id)}
                className={`min-w-[52px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-primary font-title-sm'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">
                  {tab.mobileIcon}
                </span>
                <span className="font-label-sm text-label-sm">
                  {tab.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            className={`min-w-[52px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              moreOpen || isSecondaryActive
                ? 'text-primary font-title-sm'
                : 'text-on-surface-variant hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]">
              grid_view
            </span>
            <span className="font-label-sm text-label-sm">Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
}
