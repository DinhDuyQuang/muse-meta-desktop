import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { common } from 'lowlight';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import powershell from 'highlight.js/lib/languages/powershell';
import { muse } from '../api';
import { safeExternalUrl, stabilizeStreaming } from '../markdown-stream';
import { IconCheck, IconCopy } from './Icons';
import { selectionItems, selectionTouching, useChatMenu } from './ChatMenu';

type HighlightOptions = NonNullable<Parameters<typeof rehypeHighlight>[0]>;
type HighlightTree = Parameters<ReturnType<typeof rehypeHighlight>>[0];
type HighlightFile = Parameters<ReturnType<typeof rehypeHighlight>>[1];

/** rehype-highlight that never breaks the message: a grammar error leaves the code plain. */
function rehypeHighlightSafe(options: HighlightOptions) {
  const transform = rehypeHighlight(options);
  return (tree: HighlightTree, file: HighlightFile) => {
    try {
      transform(tree, file);
    } catch {
      /* plain code is still correct code */
    }
  };
}

const REHYPE = [[rehypeHighlightSafe, { languages: { ...common, dockerfile, powershell } }]] as NonNullable<Parameters<typeof ReactMarkdown>[0]['rehypePlugins']>;
const REMARK = [remarkGfm];

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: unknown };
  children?: HastNode[];
}

/** Raw text of a hast node (what the code block copies, independent of highlight spans). */
function textOf(node: HastNode | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.value || '';
  return (node.children || []).map(textOf).join('');
}

function codeLanguage(code: HastNode | undefined): string {
  const list = code?.properties?.className;
  for (const c of Array.isArray(list) ? list : []) {
    const m = /^language-(.+)$/.exec(String(c));
    if (m) return m[1];
  }
  return '';
}

function CodeBlock({ lang, code, children }: { lang: string; code: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menu = useChatMenu();
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <div
      className="codeblock"
      // CHAT-01: "Sao chép mã" copies the code text from the Markdown tree, never the header (language, button label).
      onContextMenu={(e) => menu.open(e, 'Menu khối mã', [...selectionItems(selectionTouching(e.currentTarget)), { label: 'Sao chép mã', onClick: () => void muse.shell.copy(code) }])}
    >
      {menu.node}
      <div className="codeblock-head">
        <span className="codeblock-lang">{lang || 'text'}</span>
        <button
          type="button"
          className="btn tiny ghost codeblock-copy"
          aria-label={copied ? 'Đã sao chép mã' : 'Sao chép mã'}
          onClick={() => {
            void muse.shell.copy(code);
            setCopied(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
          <span aria-hidden="true">{copied ? 'Đã chép' : 'Sao chép'}</span>
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

const COMPONENTS: Components = {
  a: ({ href, children }) => {
    const url = safeExternalUrl(href);
    if (!url) {
      return (
        <span className="md-link-off" title={href ? `Không mở liên kết này (chỉ mở được liên kết https): ${href}` : undefined}>
          {children}
        </span>
      );
    }
    return (
      <a
        href={url}
        title={url}
        rel="noopener noreferrer"
        onClick={(e) => {
          e.preventDefault();
          void muse.shell.openExternal(url);
        }}
      >
        {children}
      </a>
    );
  },
  pre: ({ node, children }) => {
    const code = (node as HastNode | undefined)?.children?.find((c) => c.type === 'element' && c.tagName === 'code');
    // mdast-util-to-hast ends every code block with one '\n' that is not part of the code.
    const text = textOf(code).replace(/\n$/, '');
    return (
      <CodeBlock lang={codeLanguage(code)} code={text}>
        {children}
      </CodeBlock>
    );
  },
  table: ({ children }) => (
    <div className="md-table">
      <table>{children}</table>
    </div>
  ),
  img: ({ alt }) => <span className="muted">[ảnh: {alt || 'không hiển thị'}]</span>,
};

/**
 * Model output is untrusted: raw HTML is shown as text (react-markdown without
 * rehype-raw), only https links open (in the system browser), images are not
 * fetched. `streaming` renders the text through `stabilizeStreaming()` so an
 * unfinished fence or table keeps its final layout while deltas arrive.
 */
export const Markdown = memo(function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>
        {streaming ? stabilizeStreaming(text) : text}
      </ReactMarkdown>
    </div>
  );
});
