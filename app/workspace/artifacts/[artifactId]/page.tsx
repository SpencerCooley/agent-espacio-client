'use client';

import { useEffect, useState, ReactNode } from 'react';
import { useParams } from 'next/navigation';
import {
  Box,
  Typography,
  CircularProgress,
  Alert,
  Paper,
  Snackbar,
} from '@mui/material';
import ProtectedRoute from '../../../../components/auth/ProtectedRoute';
import WorkspaceLayout from '../../../../components/layout/WorkspaceLayout';
import { artifactService, Artifact } from '../../../../services/artifacts';
import { folderService } from '../../../../services/folders';
import { useShareContext } from '../../../../context/ShareContext';
import { useLiveArtifact } from '../../../../hooks/useLiveArtifact';
import dynamic from 'next/dynamic';

const NoteEditor = dynamic(() => import('../../../../components/workspace/NoteEditor'), { ssr: false });
const WorkflowEditor = dynamic(() => import('../../../../components/workspace/WorkflowEditor'), { ssr: false });
const MapEditor = dynamic(() => import('../../../../components/workspace/MapEditor'), { ssr: false });
const GalleryEditor = dynamic(() => import('../../../../components/workspace/GalleryEditor'), { ssr: false });
const ComposerEditor = dynamic(() => import('../../../../components/workspace/ComposerEditor'), { ssr: false });
const ComposerMetaPanel = dynamic(() => import('../../../../components/workspace/ComposerMetaPanel'), { ssr: false });
const RepoViewer = dynamic(() => import('../../../../components/workspace/RepoViewer'), { ssr: false });

function ArtifactViewerContent() {
  const params = useParams();
  const artifactId = params.artifactId as string;
  const { setShareTarget } = useShareContext();

  const { artifact, loading, error, deleted, lastUpdate, markSaved } = useLiveArtifact(artifactId);

  const [ancestors, setAncestors] = useState<{ id: string; name: string; is_public: boolean }[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const [updatePulse, setUpdatePulse] = useState(false);

  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'Agent Espacio';

  // Standard feedback for external updates (source of truth changed elsewhere)
  useEffect(() => {
    if (!lastUpdate) return;
    const actor = lastUpdate.actor;
    let message = 'Updated externally';
    if (actor?.type === 'agent') {
      message = 'Updated by agent';
    } else if (actor?.name) {
      message = `Updated by ${actor.name}`;
    }
    setSnackbarMessage(message);
    setUpdatePulse(true);
    const timer = setTimeout(() => setUpdatePulse(false), 1200);
    return () => clearTimeout(timer);
  }, [lastUpdate]);

  useEffect(() => {
    setActionError(null);
  }, [artifactId]);

  // Ancestors for breadcrumb + inherited public sharing
  useEffect(() => {
    if (!artifact?.folder_id) {
      setAncestors([]);
      return;
    }
    let cancelled = false;
    folderService.getFolderAncestors(artifact.folder_id)
      .then((res) => {
        if (cancelled) return;
        setAncestors(
          res.ancestors
            .filter((f) => !f.is_root)
            .map((f) => ({ id: f.id, name: f.name, is_public: f.is_public }))
        );
      })
      .catch(() => {
        if (!cancelled) setAncestors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [artifact?.id, artifact?.folder_id]);

  const shareArtifactId = artifact?.id;
  const shareName = artifact?.name;
  const shareIsPublic = artifact?.is_public;
  const shareMagicId = artifact?.public_magic_id;
  const hasPublicParent = ancestors.some((f) => f.is_public);

  // Keep the shared header's share target in sync with the live artifact
  useEffect(() => {
    if (!shareArtifactId) {
      setShareTarget(null);
      return;
    }
    setShareTarget({
      id: shareArtifactId,
      type: 'artifact',
      name: shareName || '',
      isPublic: !!shareIsPublic || hasPublicParent,
      publicMagicId: shareMagicId ?? null,
      isInherited: hasPublicParent,
      isLoading: false,
      onToggle: async () => {
        if (hasPublicParent) return;
        setActionError(null);
        try {
          const updated = await artifactService.shareArtifact(shareArtifactId);
          markSaved(updated);
          setSnackbarMessage(
            updated.is_public
              ? 'Artifact is now publicly shared'
              : 'Artifact is now private'
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Failed to toggle sharing';
          setActionError(message);
        }
      },
    });
  }, [
    shareArtifactId,
    shareName,
    shareIsPublic,
    shareMagicId,
    hasPublicParent,
    markSaved,
    setShareTarget,
  ]);

  useEffect(() => {
    return () => {
      setShareTarget(null);
    };
  }, [setShareTarget]);

  useEffect(() => {
    if (artifact) {
      const typeLabel = artifact.type.charAt(0).toUpperCase() + artifact.type.slice(1);
      document.title = `${artifact.name} | ${typeLabel} | ${siteName}`;
    }
  }, [artifact, siteName]);

  const breadcrumb = artifact
    ? [
        { label: 'Workspace', href: '/workspace' },
        ...ancestors.map((f) => ({
          label: f.name,
          href: `/workspace/folders/${f.id}`,
          folderId: f.id,
        })),
        { label: artifact.name },
      ]
    : [{ label: 'Workspace', href: '/workspace' }];

  if (loading) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb}>
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
          <CircularProgress />
        </Box>
      </WorkspaceLayout>
    );
  }

  const displayError = deleted
    ? 'This artifact was deleted'
    : error || actionError || (!artifact ? 'Artifact not found' : null);

  if (displayError || !artifact) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb}>
        <Alert severity={deleted ? 'warning' : 'error'} sx={{ mt: 2 }}>
          {displayError || 'Artifact not found'}
        </Alert>
      </WorkspaceLayout>
    );
  }

  let editorNode: ReactNode;
  let leftPanel: ReactNode | undefined;

  if (artifact.type === 'note') {
    editorNode = <NoteEditor artifact={artifact} onSaved={markSaved} />;
  } else if (artifact.type === 'workflow') {
    editorNode = <WorkflowEditor artifact={artifact} />;
  } else if (artifact.type === 'map') {
    editorNode = <MapEditor artifact={artifact} onSaved={markSaved} />;
  } else if (artifact.type === 'gallery') {
    editorNode = <GalleryEditor artifact={artifact} />;
  } else if (artifact.type === 'composer') {
    leftPanel = (
      <ComposerMetaPanel
        artifact={artifact}
        onArtifactUpdate={(updated: Artifact) => markSaved(updated)}
      />
    );
    editorNode = (
      <ComposerEditor
        artifact={artifact}
        onArtifactUpdate={(updated: Artifact) => markSaved(updated)}
      />
    );
  } else if (artifact.type === 'repo') {
    editorNode = <RepoViewer artifact={artifact} />;
  } else {
    editorNode = (
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 600, mb: 2 }}>
          {artifact.name}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Type: {artifact.type}
        </Typography>
        <Paper sx={{ p: 4, textAlign: 'center', minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Typography color="text.secondary">
            Artifact viewer coming soon for &quot;{artifact.type}&quot; artifacts
          </Typography>
        </Paper>
      </Box>
    );
  }

  return (
    <WorkspaceLayout breadcrumb={breadcrumb} leftPanel={leftPanel}>
      <Box
        sx={{
          height: '100%',
          borderRadius: 1,
          outline: '2px solid',
          outlineColor: updatePulse ? 'primary.main' : 'transparent',
          transition: 'outline-color 0.5s ease',
        }}
      >
        {editorNode}
      </Box>
      <Snackbar
        open={!!snackbarMessage}
        autoHideDuration={3000}
        onClose={() => setSnackbarMessage(null)}
        message={snackbarMessage}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </WorkspaceLayout>
  );
}

export default function ArtifactViewerPage() {
  return (
    <ProtectedRoute>
      <ArtifactViewerContent />
    </ProtectedRoute>
  );
}
