import React from 'react';

const URL_SPLIT =
  /(https?:\/\/[^\s<]+[^\s<.,;:!?)}\]'"]|www\.[^\s<]+[^\s<.,;:!?)}\]'"])/gi;

function isUrl(part: string): boolean {
  return /^https?:\/\//i.test(part) || /^www\./i.test(part);
}

function hrefForUrl(url: string): string {
  return url.startsWith('http') ? url : `https://${url}`;
}

export function linkifyText(
  text: string,
  linkClassName?: string
): React.ReactNode {
  if (!text) return null;
  const parts = text.split(URL_SPLIT);
  return parts.map((part, index) => {
    if (!part) return null;
    if (isUrl(part)) {
      return (
        <a
          key={`${index}-${part}`}
          href={hrefForUrl(part)}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClassName}
          onClick={(e) => e.stopPropagation()}
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={`${index}-text`}>{part}</React.Fragment>;
  });
}
