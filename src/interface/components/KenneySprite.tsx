import { useEffect, useState } from 'react';

interface KenneySpriteProps {
  /** Caminho público do sprite, ex.: /assets/kenney/icon-star.svg */
  src: string;
  /** Ícone Material Symbols usado se a imagem falhar ao carregar. */
  fallbackIcon?: string;
  className?: string;
}

/**
 * Sprite decorativo do pacote Kenney (CC0, ver public/assets/kenney/CREDITS.md).
 * O texto ao lado já nomeia a ação, então a imagem é aria-hidden.
 * Se o arquivo falhar, cai para o ícone Material equivalente.
 */
export function KenneySprite({ src, fallbackIcon, className = 'w-5 h-5' }: KenneySpriteProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    if (!fallbackIcon) return null;
    return (
      <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
        {fallbackIcon}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      onError={() => setFailed(true)}
      className={`${className} shrink-0 object-contain select-none pointer-events-none saturate-[0.8]`}
    />
  );
}
