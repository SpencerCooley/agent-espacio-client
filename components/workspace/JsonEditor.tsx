'use client';

import { useState, useCallback } from 'react';
import { Box, Paper, Alert, Typography } from '@mui/material';
import CodeEditor from './CodeEditor';

interface JsonEditorProps {
  content: string;
  onSave: (content: string) => Promise<void>;
}

export default function JsonEditor({ content: initialContent, onSave }: JsonEditorProps) {
  const [value, setValue] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleChange = (v: string) => {
    setValue(v);
    if (v.trim() === '') {
      setJsonError(null);
      return;
    }
    try {
      JSON.parse(v);
      setJsonError(null);
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : 'Invalid JSON');
    }
  };

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      await onSave(value);
    } finally {
      setSaving(false);
    }
  }, [value, onSave]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, minHeight: 30 }}>
        {jsonError ? (
          <Alert severity="warning" sx={{ py: 0, fontSize: '0.75rem' }}>
            {jsonError}
          </Alert>
        ) : (
          <Typography variant="caption" color="text.secondary">
            Valid JSON
          </Typography>
        )}
        <Box sx={{ flex: 1 }} />
        <Box
          component="button"
          onClick={handleSave}
          disabled={saving}
          sx={{
            px: 2,
            py: 0.75,
            borderRadius: 1,
            border: 'none',
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            fontSize: '0.8rem',
            fontWeight: 500,
            cursor: 'pointer',
            opacity: saving ? 0.6 : 1,
            '&:hover': { opacity: 0.9 },
          }}
        >
          {saving ? 'Saving...' : 'Save'}
        </Box>
      </Box>

      <Paper
        variant="outlined"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          bgcolor: 'background.default',
        }}
      >
        <CodeEditor
          value={value}
          onChange={handleChange}
          language="json"
          placeholder='{ "key": "value" }'
        />
      </Paper>
    </Box>
  );
}
