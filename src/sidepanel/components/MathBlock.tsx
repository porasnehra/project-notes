import { useMemo } from 'react';
import katex from 'katex';

interface MathBlockProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export function MathBlock({ latex, displayMode = true, className = '' }: MathBlockProps) {
  const html = useMemo(() => {
    const normalized = latex.trim().replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '');
    if (!normalized) {
      return '';
    }
    return katex.renderToString(normalized, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  }, [latex, displayMode]);

  if (!html) {
    return null;
  }

  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
