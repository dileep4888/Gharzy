import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

const PADDING_CLASSES: Record<number, string> = {
  0: '',
  1: 'p-2',
  2: 'p-4',
  3: 'p-6',
};

export function ProductImageFrame({
  src,
  alt,
  className = '',
  priority = false,
  fit = 'smart',
  insetPadding = 0,
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  fit?: 'smart' | 'cover' | 'contain';
  insetPadding?: number;
}) {
  const [failed, setFailed] = useState(false);
  const [naturalRatio, setNaturalRatio] = useState<number | null>(null);

  useEffect(() => {
    setFailed(false);
    setNaturalRatio(null);
  }, [src]);

  const padClass = PADDING_CLASSES[insetPadding] || '';

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFEA] to-[#E9E2D8] text-[#0F4C5C] p-6 text-center ${className}`}
      >
        <Package className="w-8 h-8 mb-2 opacity-60" />
        <span className="text-xs font-medium text-[#5A676B] line-clamp-2">{alt}</span>
      </div>
    );
  }

  const isSvgCard =
    src.toLowerCase().includes('.svg') || src.includes('/api/assets/card/');

  if (fit === 'contain' || (fit === 'smart' && isSvgCard)) {
    return (
      <div className={`w-full h-full bg-[#FAF8F5] flex items-center justify-center overflow-hidden ${padClass}`}>
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`w-full h-full object-contain ${className}`}
        />
      </div>
    );
  }

  const needsSoftMatte =
    fit === 'smart' &&
    naturalRatio !== null &&
    (naturalRatio < 0.9 || naturalRatio > 1.48);

  if (needsSoftMatte) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-[#FAF8F5] ${padClass}`}>
        <img
          src={src}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover blur-xl opacity-25 scale-125 pointer-events-none select-none"
        />
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`relative z-10 w-full h-full object-contain p-2 ${className}`}
        />
      </div>
    );
  }

  return (
    <div className={`w-full h-full bg-[#FAF8F5] overflow-hidden ${padClass}`}>
      <img
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setNaturalRatio(img.naturalWidth / img.naturalHeight);
          }
        }}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover object-center ${padClass ? 'rounded-lg' : ''} ${className}`}
      />
    </div>
  );
}
