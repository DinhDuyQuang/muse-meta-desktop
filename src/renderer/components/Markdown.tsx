import { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { muse } from '../api';
import { IconCheck, IconCopy } from './Icons';

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="codeblock">
      <div className="codeblock-head">
        <span>{lang || 'text'}</span>
        <button
          className="icon-btn tiny"
          title="Copy"
          onClick={() => {
            void muse.shell.copy(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Model output is untrusted: raw HTML is not rendered (react-markdown default). */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                if (href && /^https:\/\//i.test(href)) void muse.shell.openExternal(href);
              }}
              title={href}
            >
              {children}
            </a>
          ),
          code: ({ className, children }) => {
            const m = /language-(\S+)/.exec(className || '');
            const s = String(children ?? '');
            if (m || s.includes('\n')) return <CodeBlock lang={m?.[1] || ''} code={s.replace(/\n$/, '')} />;
            return <code className="inline">{children}</code>;
          },
          pre: ({ children }) => <>{children}</>,
          img: ({ alt }) => <span className="muted">[ảnh: {alt || 'không hiển thị'}]</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
