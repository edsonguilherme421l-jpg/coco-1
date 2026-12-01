export function BibliotecaView() {
  return (
    <div className="w-full max-w-4xl mx-auto px-gutter lg:px-space-lg pt-4 pb-28 flex flex-col gap-space-lg">
      <header className="bg-surface-container-low p-space-md lg:p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-sm">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[24px]">
              local_library
            </span>
          </div>
          <div>
            <h1 className="font-headline-sm text-headline-sm text-on-surface">
              Biblioteca Silvestre
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Herbário &amp; Guias 3D do Bosque dos Vagalumes
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-surface-container-highest text-on-surface-variant font-label-sm text-label-sm w-fit">
          Em Breve
        </span>
      </header>

      <section className="bg-surface-container-low p-space-lg rounded-2xl lg:rounded-3xl shadow-sm flex flex-col gap-space-md">
        <p className="font-body-md text-body-md text-on-surface-variant">
          Esta área foi organizada conforme o módulo{' '}
          <strong>Biblioteca Silvestre (Herbário &amp; Guias 3D)</strong>{' '}
          previsto na interface original. Os verbetes e modelos 3D das plantas,
          minerais e criaturas serão populados após a implementação do mundo 3D
          e da persistência.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
          {[
            { icon: 'eco', title: 'Botânica do Bosque' },
            { icon: 'diamond', title: 'Minerais & Relíquias' },
            { icon: 'emoji_nature', title: 'Fauna Poligonal' },
          ].map((shelf) => (
            <div
              key={shelf.title}
              className="p-4 rounded-2xl bg-surface-container flex items-center gap-3"
            >
              <span className="material-symbols-outlined text-primary text-[22px]">
                {shelf.icon}
              </span>
              <span className="font-label-md text-label-md text-on-surface">
                {shelf.title}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
