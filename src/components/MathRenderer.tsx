import React, { useMemo } from 'react';
import katex from 'katex';

interface MathRendererProps {
  content: string;
  className?: string;
  inline?: boolean;
  displayMode?: boolean;
}

/**
 * Tokenizes text containing $...$ or $$...$$ formulas and renders them with KaTeX.
 * When `displayMode` is true, `$...$` formulas render as block/display LaTeX equations
 * with larger fractions, sums, and limits (`\frac`, `\sum`, `\sqrt`).
 */
export function renderMathString(text: string, forceDisplayMode = false): string {
  if (!text) return '';

  // Support raw formula expressions passed without $ delimiters when displayMode is requested
  const normalizedText =
    forceDisplayMode && !text.includes('$') ? `$$${text}$$` : text;

  if (!normalizedText.includes('$')) {
    return normalizedText;
  }

  // Replace $$...$$ block math first
  let processed = normalizedText.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), {
        displayMode: true,
        throwOnError: false,
      });
    } catch {
      return `$$${math}$$`;
    }
  });

  // Replace $...$ inline math (or upgrade to displayMode if requested)
  processed = processed.replace(/\$([^\$\n]+?)\$/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), {
        displayMode: forceDisplayMode,
        throwOnError: false,
      });
    } catch {
      return `$${math}$`;
    }
  });

  return processed;
}

export const MathRenderer: React.FC<MathRendererProps> = React.memo(
  ({ content, className = '', inline = false, displayMode = false }) => {
    const renderedHtml = useMemo(() => {
      return renderMathString(content, displayMode);
    }, [content, displayMode]);

    if (!displayMode && !content.includes('$')) {
      return <span className={className}>{content}</span>;
    }

    if (inline && !displayMode) {
      return (
        <span
          className={`inline-math-container ${className}`}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      );
    }

    return (
      <div
        className={`math-block-container max-w-full overflow-x-auto no-scrollbar ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.content === nextProps.content &&
      prevProps.className === nextProps.className &&
      prevProps.inline === nextProps.inline &&
      prevProps.displayMode === nextProps.displayMode
    );
  }
);
