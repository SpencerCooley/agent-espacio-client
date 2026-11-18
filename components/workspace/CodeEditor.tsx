'use client';

import { useCallback } from 'react';
import { Box } from '@mui/material';
import Editor from 'react-simple-code-editor';
import Prism from 'prismjs';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-css';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: 'markdown' | 'json' | 'javascript' | 'typescript' | 'bash' | 'yaml' | 'python' | 'css' | 'plaintext';
  placeholder?: string;
  minHeight?: number | string;
}

export default function CodeEditor({ value, onChange, language, placeholder, minHeight = 300 }: CodeEditorProps) {
  const highlight = useCallback(
    (code: string) => {
      const grammar = Prism.languages[language];
      if (!grammar) return code;
      try {
        return Prism.highlight(code, grammar, language);
      } catch {
        return code;
      }
    },
    [language]
  );

  return (
    <Box
      sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: '#1e1e1e',
        borderRadius: 1,
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: '0.85rem',
        lineHeight: 1.6,
        '& pre': { margin: 0 },
        '& textarea': {
          outline: 'none !important',
          caretColor: '#d4d4d4',
        },
        '& .token.comment': { color: '#6a9955' },
        '& .token.prolog': { color: '#6a9955' },
        '& .token.string': { color: '#ce9178' },
        '& .token.number': { color: '#b5cea8' },
        '& .token.boolean': { color: '#569cd6' },
        '& .token.keyword': { color: '#569cd6' },
        '& .token.function': { color: '#dcdcaa' },
        '& .token.operator': { color: '#d4d4d4' },
        '& .token.punctuation': { color: '#d4d4d4' },
        '& .token.property': { color: '#9cdcfe' },
        '& .token.tag': { color: '#569cd6' },
        '& .token.attr-name': { color: '#9cdcfe' },
        '& .token.attr-value': { color: '#ce9178' },
        '& .token.selector': { color: '#d7ba7d' },
        '& .token.variable': { color: '#9cdcfe' },
        '& .token.important': { color: '#569cd6', fontWeight: 'bold' },
        '& .token.title': { color: '#569cd6', fontWeight: 'bold' },
        '& .token.bold': { fontWeight: 'bold' },
        '& .token.italic': { fontStyle: 'italic' },
        '& .token.code': { color: '#ce9178' },
        '& .token.url': { color: '#9cdcfe' },
        '& .token.builtin': { color: '#dcdcaa' },
      }}
    >
      <Editor
        value={value}
        onValueChange={onChange}
        highlight={highlight}
        padding={16}
        placeholder={placeholder}
        textareaClassName="code-editor-textarea"
        style={{
          fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
          fontSize: '0.85rem',
          lineHeight: 1.6,
          color: '#d4d4d4',
          minHeight,
          flex: 1,
          overflow: 'auto',
        }}
      />
    </Box>
  );
}
