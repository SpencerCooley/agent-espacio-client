'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Box,
  Typography,
  Grid,
  CircularProgress,
  Alert,
  Button,
  Snackbar,
  Menu,
  MenuItem,
  Fade,
  Chip,
  Tooltip,
} from '@mui/material';
import { CreateNewFolder, UploadFile, Handyman as HandymanIcon, Share as ShareIcon } from '@mui/icons-material';
import ProtectedRoute from '../../../../components/auth/ProtectedRoute';
import WorkspaceLayout from '../../../../components/layout/WorkspaceLayout';
import FolderItemCard from '../../../../components/workspace/FolderItemCard';
import CreateFolderDialog from '../../../../components/workspace/CreateFolderDialog';
import DeleteConfirmDialog from '../../../../components/workspace/DeleteConfirmDialog';
import { folderService, FolderContentsResponse, FolderItem } from '../../../../services/folders';
import { assetService } from '../../../../services/assets';
import { artifactService, ArtifactType } from '../../../../services/artifacts';
import { useWebSocket } from '../../../../context/WebSocketContext';
import { getSubtypeLabel } from '../../../../lib/subtype-labels';
import SharePanel from '../../../../components/workspace/SharePanel';
import UploadProgressPanel, { UploadItem } from '../../../../components/workspace/UploadProgressPanel';

const ROOT_FOLDER_ID = '00000000-0000-0000-0000-000000000001';

interface BreadcrumbItem {
  label: string;
  href?: string;
  folderId?: string;
}

/**
 * Subtle gradient sheen that sweeps across the content area while uploads
 * are in flight. Purely decorative — pointer events pass through.
 */
function UploadSweepOverlay({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 1,
        borderRadius: 2,
        '@keyframes uploadSweep': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(250%)' },
        },
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: '40%',
          background: (theme) =>
            `linear-gradient(105deg, transparent, ${theme.palette.primary.main}12, ${theme.palette.primary.main}24, ${theme.palette.primary.main}12, transparent)`,
          animation: 'uploadSweep 2.4s ease-in-out infinite',
        },
      }}
    />
  );
}

function FolderExplorerContent() {
  const params = useParams();
  const router = useRouter();
  const folderId = params.folderId as string;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [data, setData] = useState<FolderContentsResponse | null>(null);
  const dataRef = useRef<FolderContentsResponse | null>(null);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const [ancestors, setAncestors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Dialog states
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<FolderItem | null>(null);

  // Artifact creation state
  const [artifactTypes, setArtifactTypes] = useState<ArtifactType[]>([]);
  const [artifactTypeAnchor, setArtifactTypeAnchor] = useState<HTMLElement | null>(null);
  const [creatingArtifact, setCreatingArtifact] = useState(false);

  // Drag-and-drop state
  const [isDragOver, setIsDragOver] = useState(false);

  // Upload queue state — one entry per in-flight file
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const uploadCounterRef = useRef(0);
  const activeUploadCount = uploads.filter((u) => u.status === 'uploading').length;

  // Real-time: track newly added items for highlight animation
  const [newItemIds, setNewItemIds] = useState<Set<string>>(new Set());

  // Share state
  const [isPublic, setIsPublic] = useState(false);
  const [publicMagicId, setPublicMagicId] = useState<string | null>(null);
  const [isShareLoading, setIsShareLoading] = useState(false);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [parentIsPublic, setParentIsPublic] = useState(false);

  // Type filter state
  type ActiveFilter =
    | 'all'
    | { kind: 'folder' }
    | { kind: 'artifact'; subtype?: string }
    | { kind: 'asset'; subtype?: string };
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');

  // Dropdown anchors for filter pills
  const [artifactFilterAnchor, setArtifactFilterAnchor] = useState<HTMLElement | null>(null);
  const [assetFilterAnchor, setAssetFilterAnchor] = useState<HTMLElement | null>(null);

  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'Agent Espacio';

  // Ref-based drag counter to handle nested drag enter/leave
  const dragCounterRef = useRef(0);
  const { subscribe, unsubscribe } = useWebSocket();

  const loadContents = useCallback(async () => {
    if (!folderId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await folderService.getFolderContents(folderId);
      setData(response);
      setIsPublic(response.folder.is_public);
      setPublicMagicId(response.folder.public_magic_id);
      // Fetch ancestors for breadcrumb
      const ancestorsRes = await folderService.getFolderAncestors(folderId);
      const chain = ancestorsRes.ancestors
        .filter((f) => !f.is_root && f.id !== folderId)
        .map((f) => ({
          id: f.id,
          name: f.name,
        }));
      setAncestors(chain);
      // Check if any ancestor is publicly shared (inherited public status)
      const hasPublicParent = ancestorsRes.ancestors.some(
        (f) => !f.is_root && f.id !== folderId && f.is_public
      );
      setParentIsPublic(hasPublicParent);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load folder contents';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [folderId]);

  const handleToggleShare = useCallback(async () => {
    if (!folderId || isShareLoading) return;
    setIsShareLoading(true);
    try {
      const response = await folderService.shareFolder(folderId);
      setIsPublic(response.is_public);
      setPublicMagicId(response.public_magic_id);
      setSuccessMessage(
        response.is_public
          ? 'Folder is now publicly shared'
          : 'Folder is now private'
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to toggle sharing';
      setError(message);
    } finally {
      setIsShareLoading(false);
    }
  }, [folderId, isShareLoading]);

  useEffect(() => {
    loadContents();
  }, [loadContents]);

  useEffect(() => {
    if (data?.folder?.name) {
      document.title = `${data.folder.name} | Folder | ${siteName}`;
    }
  }, [data, siteName]);

  useEffect(() => {
    artifactService.getArtifactDocs()
      .then((res) => setArtifactTypes(res.types ?? []))
      .catch(() => {});
  }, []);

  // Subscribe to real-time folder updates
  useEffect(() => {
    if (!folderId) return;

    const channel = `folder:${folderId}`;
    const handleEvent = (event: any) => {
      // Refresh folder contents on any change
      folderService.getFolderContents(folderId)
        .then((response) => {
          // Track new items for highlight animation
          const oldIds = new Set(dataRef.current?.items.map((i) => i.id) ?? []);
          const newIds = new Set<string>();
          for (const item of response.items) {
            if (!oldIds.has(item.id)) {
              newIds.add(item.id);
            }
          }
          if (newIds.size > 0) {
            setNewItemIds(newIds);
            setTimeout(() => {
              setNewItemIds(new Set());
            }, 2000);
          }
          setData(response);
        })
        .catch(() => {});
    };

    subscribe(channel, handleEvent);
    return () => {
      unsubscribe(channel, handleEvent);
    };
  }, [folderId, subscribe, unsubscribe]);

  const showSuccess = (message: string) => {
    setSuccessMessage(message);
  };

  const handleCloseSuccess = () => {
    setSuccessMessage(null);
  };

  // Delete handlers
  const handleDeleteRequest = (item: FolderItem) => {
    setItemToDelete(item);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return;
    try {
      if (itemToDelete.kind === 'folder') {
        await folderService.deleteFolder(itemToDelete.id);
      } else if (itemToDelete.kind === 'asset') {
        await assetService.deleteAsset(itemToDelete.id);
      } else if (itemToDelete.kind === 'artifact') {
        await artifactService.deleteArtifact(itemToDelete.id);
      }
      showSuccess(`"${itemToDelete.name}" deleted successfully`);
      loadContents();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete item';
      setError(message);
    } finally {
      setDeleteDialogOpen(false);
      setItemToDelete(null);
    }
  };

  // Rename handler (folders only)
  const handleRename = async (item: FolderItem, newName: string) => {
    if (item.kind !== 'folder') return;
    try {
      await folderService.updateFolder(item.id, newName);
      showSuccess(`Renamed to "${newName}"`);
      loadContents();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to rename folder';
      setError(message);
      throw err;
    }
  };

  // Move handler (drag-and-drop between folders)
  const handleMoveItem = async (draggedItem: FolderItem, targetFolderId: string) => {
    try {
      if (draggedItem.kind === 'folder') {
        await folderService.moveFolder(draggedItem.id, targetFolderId);
      } else if (draggedItem.kind === 'asset') {
        await assetService.moveAsset(draggedItem.id, targetFolderId);
      } else if (draggedItem.kind === 'artifact') {
        await artifactService.moveArtifact(draggedItem.id, targetFolderId);
      }
      showSuccess(`Moved "${draggedItem.name}"`);
      loadContents();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to move item';
      setError(message);
      throw err;
    }
  };

  // Shared upload pipeline — registers each file in the progress queue
  // and uploads all files in parallel with per-file progress updates.
  const startUploads = async (files: FileList, targetFolderId: string) => {
    const fileArray = Array.from(files);
    const newItems: UploadItem[] = fileArray.map((file) => {
      uploadCounterRef.current += 1;
      return {
        id: `upload-${Date.now()}-${uploadCounterRef.current}`,
        name: file.name,
        size: file.size,
        progress: 0,
        status: 'uploading',
      };
    });
    setUploads((prev) => [...prev, ...newItems]);

    const results = await Promise.all(
      fileArray.map(async (file, i) => {
        const item = newItems[i];
        try {
          await assetService.uploadAsset(file, targetFolderId, (percent) => {
            updateUpload(item.id, { progress: percent });
          });
          updateUpload(item.id, { progress: 100, status: 'success' });
          return true;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Upload failed';
          updateUpload(item.id, { status: 'error', error: message });
          return false;
        }
      })
    );

    const uploadedCount = results.filter(Boolean).length;
    if (uploadedCount > 0) {
      showSuccess(`${uploadedCount} file${uploadedCount > 1 ? 's' : ''} uploaded successfully`);
      loadContents();
    }
    // Failed uploads are surfaced per-file as red rows in UploadProgressPanel —
    // never via the page-level `error` state, which replaces the whole screen.
  };

  const updateUpload = (id: string, patch: Partial<UploadItem>) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  };

  const removeUpload = (id: string) => {
    setUploads((prev) => prev.filter((u) => u.id !== id));
  };

  // Upload handler for dropping onto folder cards
  const handleUploadToFolder = async (targetFolderId: string, files: FileList) => {
    await startUploads(files, targetFolderId);
  };

  // Artifact creation handler
  const handleCreateArtifact = async (type: ArtifactType) => {
    setArtifactTypeAnchor(null);
    setCreatingArtifact(true);
    try {
      // Always start with empty content — example_content is for AI docs only.
      const content: any = {};

      const artifact = await artifactService.createArtifact({
        name: `New ${type.name}`,
        type: type.key,
        content,
        folder_id: folderId,
      });
      router.push(`/workspace/artifacts/${artifact.id}`);
    } catch {
      setError('Failed to create artifact');
    } finally {
      setCreatingArtifact(false);
    }
  };

  // File upload handlers
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    await uploadFiles(files);
    event.target.value = ''; // Reset input
  };

  const uploadFiles = async (files: FileList) => {
    await startUploads(files, folderId);
  };

  // Drag-and-drop handlers for parent drop zone
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragOver(false);

    // External file drop → upload to current folder
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await uploadFiles(e.dataTransfer.files);
      return;
    }

    // Internal item drop → move to current folder
    const data = e.dataTransfer.getData('application/json');
    if (data) {
      try {
        const draggedItem = JSON.parse(data) as FolderItem;
        // Can't drop an item onto the folder it's already in
        if (draggedItem.kind === 'folder') {
          // For folders, check if target is same as current parent
          // The parent drop zone means "move to current folder"
          await handleMoveItem(draggedItem, folderId);
        } else {
          await handleMoveItem(draggedItem, folderId);
        }
      } catch {
        // Ignore parse errors
      }
    }
  };

  // Compute type counts from items
  const getAssetSubtype = (item: FolderItem): string => {
    if (item.is_image || item.mime_type?.startsWith('image/')) return 'image';
    if (item.mime_type?.startsWith('video/')) return 'video';
    if (item.mime_type?.startsWith('audio/')) return 'audio';
    if (item.is_markdown || item.mime_type === 'text/markdown' || item.mime_type === 'text/x-markdown') return 'markdown';
    if (item.mime_type === 'application/json') return 'json';
    return 'other';
  };

  const rawItems = data?.items ?? [];

  const typeCounts = (() => {
    const counts = {
      all: rawItems.length,
      folder: 0,
      artifact: {} as Record<string, number>,
      asset: {} as Record<string, number>,
    };
    for (const item of rawItems) {
      if (item.kind === 'folder') {
        counts.folder++;
      } else if (item.kind === 'artifact') {
        const subtype = item.type || 'artifact';
        counts.artifact[subtype] = (counts.artifact[subtype] || 0) + 1;
      } else if (item.kind === 'asset') {
        const subtype = getAssetSubtype(item);
        counts.asset[subtype] = (counts.asset[subtype] || 0) + 1;
      }
    }
    return counts;
  })();

  const filteredItems = rawItems.filter((item) => {
    if (activeFilter === 'all') return true;
    if (activeFilter.kind === 'folder') return item.kind === 'folder';
    if (activeFilter.kind === 'artifact') {
      if (!activeFilter.subtype) return item.kind === 'artifact';
      return item.kind === 'artifact' && item.type === activeFilter.subtype;
    }
    if (activeFilter.kind === 'asset') {
      if (!activeFilter.subtype) return item.kind === 'asset';
      return item.kind === 'asset' && getAssetSubtype(item) === activeFilter.subtype;
    }
    return true;
  });

  const getFilterLabel = (): string => {
    if (activeFilter === 'all') return '';
    if (activeFilter.kind === 'folder') return 'Folders';
    if (activeFilter.kind === 'artifact') {
      const subtype = activeFilter.subtype;
      if (!subtype) return 'Artifacts';
      return getSubtypeLabel(subtype);
    }
    if (activeFilter.kind === 'asset') {
      const subtype = activeFilter.subtype;
      if (!subtype) return 'Assets';
      return getSubtypeLabel(subtype);
    }
    return '';
  };

  // Ancestors are already scope-clamped by the API (editors don't see My Drive
  // when outside their grants). Home crumb always points at /workspace.
  // Workspace is droppable to the root folder (My Drive) to restore
  // drag-to-root via breadcrumbs.
  const breadcrumb: BreadcrumbItem[] = data
    ? [
        { label: 'Workspace', href: '/workspace', folderId: ROOT_FOLDER_ID },
        ...ancestors.map((f) => ({
          label: f.name,
          href: `/workspace/folders/${f.id}`,
          folderId: f.id,
        })),
        { label: data.folder.name },
      ]
    : [{ label: 'Workspace', href: '/workspace', folderId: ROOT_FOLDER_ID }];

  // Breadcrumb drop handler
  const handleDropOnBreadcrumb = async (targetFolderId: string, event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();

    // External file drop
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      await handleUploadToFolder(targetFolderId, event.dataTransfer.files);
      return;
    }

    // Internal item drop
    const data = event.dataTransfer.getData('application/json');
    if (data) {
      try {
        const draggedItem = JSON.parse(data) as FolderItem;
        await handleMoveItem(draggedItem, targetFolderId);
      } catch {
        // Ignore parse errors
      }
    }
  };

  if (loading) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb} onDropOnBreadcrumb={handleDropOnBreadcrumb}>
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
          <CircularProgress />
        </Box>
      </WorkspaceLayout>
    );
  }

  if (error || !data) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb} onDropOnBreadcrumb={handleDropOnBreadcrumb}>
        <Alert severity="error" sx={{ mt: 2 }}>
          {error || 'Failed to load folder'}
        </Alert>
      </WorkspaceLayout>
    );
  }

  const { folder, items, total_items } = data;

  return (
    <WorkspaceLayout
      breadcrumb={breadcrumb}
      onDropOnBreadcrumb={handleDropOnBreadcrumb}
      rightPanel={
        showSharePanel && folder.parent_id && !parentIsPublic ? (
          <SharePanel
            itemId={folderId}
            itemType="folder"
            isPublic={isPublic}
            publicMagicId={publicMagicId}
            onToggle={handleToggleShare}
          />
        ) : undefined
      }
    >
      <Snackbar
        open={!!successMessage}
        autoHideDuration={4000}
        onClose={handleCloseSuccess}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert onClose={handleCloseSuccess} severity="success" sx={{ width: '100%' }}>
          {successMessage}
        </Alert>
      </Snackbar>

      {/* Hidden file input for upload button */}
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: 'none' }}
        onChange={handleFileSelect}
        multiple
      />

      {/* Create Folder Dialog */}
      <CreateFolderDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        parentFolderId={folderId}
        onSuccess={() => {
          showSuccess('Folder created successfully');
          loadContents();
        }}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmDialog
        open={deleteDialogOpen}
        onClose={() => {
          setDeleteDialogOpen(false);
          setItemToDelete(null);
        }}
        onConfirm={handleDeleteConfirm}
        itemName={itemToDelete?.name || ''}
        itemKind={itemToDelete?.kind || 'folder'}
      />

      <Box
        sx={{
          mb: 3,
          display: 'flex',
          alignItems: { xs: 'stretch', sm: 'center' },
          justifyContent: 'space-between',
          flexDirection: { xs: 'column', sm: 'row' },
          gap: { xs: 1.5, sm: 0 },
        }}
      >
        <Box>
          <Typography variant="h5" component="h1" sx={{ fontWeight: 600 }}>
            {folder.name}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {activeFilter === 'all'
              ? `${total_items} ${total_items === 1 ? 'item' : 'items'}`
              : `Showing ${filteredItems.length} of ${total_items} items · ${getFilterLabel()}`}
            {activeUploadCount > 0 &&
              ` • Uploading ${activeUploadCount} file${activeUploadCount > 1 ? 's' : ''}…`}
          </Typography>
        </Box>
        <Box
          sx={{
            display: 'flex',
            gap: { xs: 0.5, sm: 1 },
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: { xs: 'flex-start', sm: 'flex-end' },
          }}
        >
          {/* Share toggle button - only for non-root folders not under a public parent */}
          {folder.parent_id && !parentIsPublic && (
            <Tooltip title={showSharePanel ? 'Hide sharing' : 'Share folder'}>
              <Button
                variant={showSharePanel ? "contained" : "outlined"}
                size="small"
                startIcon={<ShareIcon />}
                onClick={() => setShowSharePanel(!showSharePanel)}
                color={isPublic ? "success" : "primary"}
                aria-label={showSharePanel ? 'Hide sharing' : 'Share folder'}
                sx={{ minWidth: 0, px: { xs: 1.25, sm: 1.5 } }}
              >
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                  {showSharePanel ? 'Hide' : 'Share'}
                </Box>
              </Button>
            </Tooltip>
          )}
          <Tooltip title="New Folder">
            <Button
              variant="outlined"
              size="small"
              startIcon={<CreateNewFolder />}
              onClick={() => setCreateDialogOpen(true)}
              aria-label="New Folder"
              sx={{ minWidth: 0, px: { xs: 1.25, sm: 1.5 } }}
            >
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                New Folder
              </Box>
            </Button>
          </Tooltip>
          <Button
            variant="outlined"
            size="small"
            startIcon={<HandymanIcon />}
            onClick={(e) => setArtifactTypeAnchor(e.currentTarget)}
            disabled={creatingArtifact}
            aria-label="New Artifact"
            sx={{ minWidth: 0, px: { xs: 1.25, sm: 1.5 } }}
          >
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              New Artifact
            </Box>
          </Button>
          <Menu
            anchorEl={artifactTypeAnchor}
            open={Boolean(artifactTypeAnchor)}
            onClose={() => setArtifactTypeAnchor(null)}
          >
            {artifactTypes.map((t) => (
              <MenuItem key={t.key} onClick={() => handleCreateArtifact(t)}>
                {t.name}
              </MenuItem>
            ))}
          </Menu>
          <Tooltip title="Upload files">
            <Button
              variant="contained"
              size="small"
              startIcon={<UploadFile />}
              onClick={handleUploadClick}
              aria-label="Upload files"
              sx={{ minWidth: 0, px: { xs: 1.25, sm: 1.5 } }}
            >
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                Upload
              </Box>
            </Button>
          </Tooltip>
        </Box>
      </Box>

      {/* Type filter pills */}
      {(typeCounts.all > 0) && (
        <Box sx={{ display: 'flex', gap: 1, mb: 3, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip
            label={`All (${typeCounts.all})`}
            color={activeFilter === 'all' ? 'primary' : 'default'}
            variant={activeFilter === 'all' ? 'filled' : 'outlined'}
            onClick={() => setActiveFilter('all')}
            sx={{ fontWeight: 600 }}
          />

          {/* Artifacts pill with dropdown */}
          {Object.keys(typeCounts.artifact).length > 0 && (
            <>
              <Chip
                label={`Artifacts (${Object.values(typeCounts.artifact).reduce((a, b) => a + b, 0)})`}
                color={typeof activeFilter === 'object' && activeFilter.kind === 'artifact' ? 'primary' : 'default'}
                variant={typeof activeFilter === 'object' && activeFilter.kind === 'artifact' ? 'filled' : 'outlined'}
                onClick={(e) => setArtifactFilterAnchor(e.currentTarget)}
                onDelete={typeof activeFilter === 'object' && activeFilter.kind === 'artifact' ? () => setActiveFilter('all') : undefined}
                sx={{ fontWeight: 600 }}
              />
              <Menu
                anchorEl={artifactFilterAnchor}
                open={Boolean(artifactFilterAnchor)}
                onClose={() => setArtifactFilterAnchor(null)}
              >
                <MenuItem
                  onClick={() => {
                    setActiveFilter({ kind: 'artifact' });
                    setArtifactFilterAnchor(null);
                  }}
                  selected={typeof activeFilter === 'object' && activeFilter.kind === 'artifact' && !activeFilter.subtype}
                >
                  All Artifacts ({Object.values(typeCounts.artifact).reduce((a, b) => a + b, 0)})
                </MenuItem>
                {Object.entries(typeCounts.artifact)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([subtype, count]) => (
                    <MenuItem
                      key={subtype}
                      onClick={() => {
                        setActiveFilter({ kind: 'artifact', subtype });
                        setArtifactFilterAnchor(null);
                      }}
                      selected={typeof activeFilter === 'object' && activeFilter.kind === 'artifact' && activeFilter.subtype === subtype}
                    >
                      {getSubtypeLabel(subtype)} ({count})
                    </MenuItem>
                  ))}
              </Menu>
            </>
          )}

          {/* Assets pill with dropdown */}
          {Object.keys(typeCounts.asset).length > 0 && (
            <>
              <Chip
                label={`Assets (${Object.values(typeCounts.asset).reduce((a, b) => a + b, 0)})`}
                color={typeof activeFilter === 'object' && activeFilter.kind === 'asset' ? 'primary' : 'default'}
                variant={typeof activeFilter === 'object' && activeFilter.kind === 'asset' ? 'filled' : 'outlined'}
                onClick={(e) => setAssetFilterAnchor(e.currentTarget)}
                onDelete={typeof activeFilter === 'object' && activeFilter.kind === 'asset' ? () => setActiveFilter('all') : undefined}
                sx={{ fontWeight: 600 }}
              />
              <Menu
                anchorEl={assetFilterAnchor}
                open={Boolean(assetFilterAnchor)}
                onClose={() => setAssetFilterAnchor(null)}
              >
                <MenuItem
                  onClick={() => {
                    setActiveFilter({ kind: 'asset' });
                    setAssetFilterAnchor(null);
                  }}
                  selected={typeof activeFilter === 'object' && activeFilter.kind === 'asset' && !activeFilter.subtype}
                >
                  All Assets ({Object.values(typeCounts.asset).reduce((a, b) => a + b, 0)})
                </MenuItem>
                {Object.entries(typeCounts.asset)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([subtype, count]) => (
                    <MenuItem
                      key={subtype}
                      onClick={() => {
                        setActiveFilter({ kind: 'asset', subtype });
                        setAssetFilterAnchor(null);
                      }}
                      selected={typeof activeFilter === 'object' && activeFilter.kind === 'asset' && activeFilter.subtype === subtype}
                    >
                      {getSubtypeLabel(subtype)} ({count})
                    </MenuItem>
                  ))}
              </Menu>
            </>
          )}

          {/* Folders pill */}
          {typeCounts.folder > 0 && (
            <Chip
              label={`Folders (${typeCounts.folder})`}
              color={typeof activeFilter === 'object' && activeFilter.kind === 'folder' ? 'primary' : 'default'}
              variant={typeof activeFilter === 'object' && activeFilter.kind === 'folder' ? 'filled' : 'outlined'}
              onClick={() => setActiveFilter({ kind: 'folder' })}
              onDelete={typeof activeFilter === 'object' && activeFilter.kind === 'folder' ? () => setActiveFilter('all') : undefined}
              sx={{ fontWeight: 600 }}
            />
          )}
        </Box>
      )}

      {filteredItems.length === 0 ? (
        <Box
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            py: 8,
            minHeight: 200,
            p: 5,
            border: isDragOver ? '2px dashed' : '2px solid transparent',
            borderColor: isDragOver ? 'primary.main' : 'transparent',
            borderRadius: 2,
            bgcolor: isDragOver ? 'action.hover' : 'background.paper',
            color: 'text.secondary',
            position: 'relative',
            transition: 'all 0.2s ease',
          }}
        >
          <UploadSweepOverlay active={activeUploadCount > 0} />
          {isDragOver ? (
            <Typography variant="h6" color="primary.main" sx={{ fontWeight: 500 }}>
              Drop files here
            </Typography>
          ) : (
            <>
              <Typography variant="h6" sx={{ mb: 1 }}>
                {activeFilter === 'all' ? 'This folder is empty' : 'No items match this filter'}
              </Typography>
              <Typography variant="body2">
                {activeFilter === 'all'
                  ? 'Upload files, create folders, or add artifacts to get started.'
                  : 'Try selecting a different filter or add new items.'}
              </Typography>
            </>
          )}
        </Box>
      ) : (
        <Box
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          sx={{
            minHeight: 200,
            p: 5,
            border: isDragOver ? '2px dashed' : '2px solid transparent',
            borderColor: isDragOver ? 'primary.main' : 'transparent',
            borderRadius: 2,
            bgcolor: isDragOver
              ? 'action.hover'
              : 'background.paper',
            transition: 'all 0.2s ease',
            position: 'relative',
          }}
        >
          <UploadSweepOverlay active={activeUploadCount > 0} />
          {isDragOver && (
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1,
                pointerEvents: 'none',
              }}
            >
              <Typography variant="h6" color="primary.main" sx={{ fontWeight: 500 }}>
                Drop files here
              </Typography>
            </Box>
          )}
          <Grid container spacing={4} sx={{ opacity: isDragOver ? 0.3 : 1, transition: 'opacity 0.2s ease' }}>
            {filteredItems.map((item: FolderItem) => (
              <Grid item xs={6} sm={4} md={3} lg={2} key={item.id}>
                <Fade in={true} timeout={newItemIds.has(item.id) ? 1000 : 0}>
                  <Box>
                    <FolderItemCard
                      item={item}
                      onDelete={handleDeleteRequest}
                      onRename={item.kind === 'folder' ? handleRename : undefined}
                      onMoveItem={handleMoveItem}
                      onUploadToFolder={handleUploadToFolder}
                      isNew={newItemIds.has(item.id)}
                    />
                  </Box>
                </Fade>
              </Grid>
            ))}
          </Grid>
        </Box>
      )}

      <UploadProgressPanel uploads={uploads} onRemove={removeUpload} />
    </WorkspaceLayout>
  );
}

export default function FolderExplorerPage() {
  return (
    <ProtectedRoute>
      <FolderExplorerContent />
    </ProtectedRoute>
  );
}
