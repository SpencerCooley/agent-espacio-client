'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  Box,
  Typography,
  CircularProgress,
  Alert,
  Paper,
  Button,
  Divider,
  Snackbar,
  Switch,
  TextField,
  IconButton,
  Tooltip,
  Chip,
} from '@mui/material';
import { Download, ContentCopy, Public, Lock } from '@mui/icons-material';
import ProtectedRoute from '../../../../components/auth/ProtectedRoute';
import WorkspaceLayout from '../../../../components/layout/WorkspaceLayout';
import MarkdownEditor from '../../../../components/workspace/MarkdownEditor';
import JsonEditor from '../../../../components/workspace/JsonEditor';
import GlbViewer from '../../../../components/workspace/GlbViewer';
import { SmartVideoPlayer } from '../../../../components/ui/SmartVideoPlayer';
import { AudioPlayerThemed } from '../../../../components/ui/AudioPlayer';
import { assetService, Asset, getAssetSignedUrl } from '../../../../services/assets';
import { folderService } from '../../../../services/folders';
import { API_BASE_URL } from '../../../../services/api';
import { useSignedAssetUrl } from '../../../../hooks/useSignedAssetUrl';
import { useAuthStreamingUrl } from '../../../../hooks/useAuthStreamingUrl';

function AssetViewerContent() {
  const params = useParams();
  const assetId = params.assetId as string;

  const [asset, setAsset] = useState<Asset | null>(null);
  const [ancestors, setAncestors] = useState<{ id: string; name: string; is_public: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Share state
  const [isPublic, setIsPublic] = useState(false);
  const [publicMagicId, setPublicMagicId] = useState<string | null>(null);
  const [isInherited, setIsInherited] = useState(false);
  const [isShareLoading, setIsShareLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Text content state (markdown / json)
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'Agent Espacio';

  useEffect(() => {
    if (!assetId) return;

    setLoading(true);
    setError(null);
    setTextContent(null);

    assetService.getAsset(assetId)
      .then((response) => {
        // Embed-read allows GET for composer/gallery references, but the
        // workspace asset page requires strict folder scope.
        if (response.in_scope === false) {
          setError('You do not have access to this asset');
          setAsset(null);
          setLoading(false);
          return;
        }

        setAsset(response);
        setIsPublic(response.is_public);
        setPublicMagicId(response.public_magic_id);

        if (response.folder_id) {
          folderService.getFolderAncestors(response.folder_id)
            .then((res) => {
              const chain = res.ancestors
                .filter((f) => !f.is_root)
                .map((f) => ({
                  id: f.id,
                  name: f.name,
                  is_public: f.is_public,
                }));
              setAncestors(chain);

              // Check if any ancestor is public (inherited)
              const hasPublicParent = chain.some((f) => f.is_public);
              setIsInherited(hasPublicParent);
              if (hasPublicParent) {
                setIsPublic(true);
              }
            })
            .catch(() => {
              setAncestors([]);
            });
        }

        // Fetch content for text-editable files (markdown, json)
        const isJsonFile =
          response.mime_type === 'application/json' ||
          response.file_extension === 'json';
        if (response.is_markdown || isJsonFile) {
          setLoadingContent(true);
          assetService.getContent(assetId)
            .then((content) => {
              setTextContent(content);
              setLoadingContent(false);
            })
            .catch(() => {
              setLoadingContent(false);
            });
        }

        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'Failed to load asset');
        setLoading(false);
      });
  }, [assetId]);

  useEffect(() => {
    if (asset) {
      document.title = `${asset.name} | Asset | ${siteName}`;
    }
  }, [asset, siteName]);

  const handleSaveText = useCallback(async (content: string) => {
    if (!assetId) return;
    await assetService.updateContent(assetId, content);
    setSuccessMessage('File saved');
  }, [assetId]);

  const handleToggleShare = useCallback(async () => {
    if (!assetId || isShareLoading || isInherited) return;
    setIsShareLoading(true);
    try {
      const response = await assetService.shareAsset(assetId);
      setIsPublic(response.is_public);
      setPublicMagicId(response.public_magic_id);
      setSuccessMessage(
        response.is_public
          ? 'Asset is now publicly shared'
          : 'Asset is now private'
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to toggle sharing';
      setError(message);
    } finally {
      setIsShareLoading(false);
    }
  }, [assetId, isShareLoading, isInherited]);

  const handleCopy = useCallback(() => {
    // When inherited, use the asset's ID directly since it's accessible via parent's public URL
    const targetId = publicMagicId || (isInherited ? assetId : null);
    if (targetId) {
      const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/public/view/${targetId}`;
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [publicMagicId, isInherited, assetId]);

  const breadcrumb = asset
    ? [
        { label: 'Workspace', href: '/workspace' },
        ...ancestors.map((f) => ({
          label: f.name,
          href: `/workspace/folders/${f.id}`,
          folderId: f.id,
        })),
        { label: asset.name },
      ]
    : [{ label: 'Workspace', href: '/workspace' }];

  const dims = asset?.file_meta
    ? `${asset.file_meta.width} \u00d7 ${asset.file_meta.height}`
    : null;

  const thumbSizes = asset?.file_meta?.thumbnails
    ? Object.keys(asset.file_meta.thumbnails).map(Number)
    : [];

  const imageSrc = useSignedAssetUrl(
    asset?.is_image ? asset.id : null
  );

  const videoSrc = useAuthStreamingUrl(
    asset?.mime_type?.startsWith('video/') ? asset.id : null
  );

  const videoPosterSrc = useSignedAssetUrl(
    asset?.mime_type?.startsWith('video/') ? asset.id : null,
    512
  );

  const audioSrc = useAuthStreamingUrl(
    asset?.mime_type?.startsWith('audio/') ? asset.id : null
  );

  const pdfSrc = useSignedAssetUrl(
    asset?.mime_type === 'application/pdf' ? asset.id : null
  );

  const glbSrc = useSignedAssetUrl(
    asset?.mime_type === 'model/gltf-binary' ? asset.id : null
  );

  const handleDownload = async (assetId: string, filename: string, size?: number) => {
    try {
      const signedPath = await getAssetSignedUrl(assetId, size);
      const url = `${API_BASE_URL}${signedPath}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Download failed:', err);
    }
  };

  // When inherited, use the asset's ID directly since it's accessible via parent's public URL
  const publicUrl = publicMagicId
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/public/view/${publicMagicId}`
    : isInherited && assetId
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/public/view/${assetId}`
    : '';

  // Video / audio detection (needed by left panel and main view)
  const isVideoAsset = asset?.mime_type?.startsWith('video/');
  const isAudioAsset = asset?.mime_type?.startsWith('audio/');
  const isPdfAsset = asset?.mime_type === 'application/pdf';
  const isGlbAsset = asset?.mime_type === 'model/gltf-binary';
  const isJsonAsset =
    asset?.mime_type === 'application/json' || asset?.file_extension === 'json';

  // Left panel: file metadata + share
  const leftPanel = asset ? (
    <Box sx={{ p: 2 }}>
      {/* File Info */}
      <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600 }}>
        File Info
      </Typography>
      <Box sx={{ mb: 2 }}>
        <Typography variant="caption" color="text.secondary" display="block">
          Name
        </Typography>
        <Typography variant="body2">{asset.name}</Typography>
      </Box>
      <Box sx={{ mb: 2 }}>
        <Typography variant="caption" color="text.secondary" display="block">
          Type
        </Typography>
        <Typography variant="body2">{asset.mime_type}</Typography>
      </Box>
      {dims && asset.is_image && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="caption" color="text.secondary" display="block">
            Dimensions
          </Typography>
          <Typography variant="body2">{dims}</Typography>
        </Box>
      )}
      <Box sx={{ mb: 2 }}>
        <Typography variant="caption" color="text.secondary" display="block">
          Size
        </Typography>
        <Typography variant="body2">{asset.human_readable_size}</Typography>
      </Box>
      <Box sx={{ mb: 2 }}>
        <Typography variant="caption" color="text.secondary" display="block">
          Created
        </Typography>
        <Typography variant="body2">
          {new Date(asset.created_at).toLocaleDateString()}
        </Typography>
      </Box>

      {(asset.is_image || isGlbAsset) && thumbSizes.length > 0 && (
        <>
          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 600 }}>
            Thumbnails
          </Typography>
          {thumbSizes.map((size) => {
            const meta = asset.file_meta!.thumbnails![String(size)];
            const label = meta
              ? `${size}px (${meta.w} \u00d7 ${meta.h}, ${(meta.size_bytes / 1024).toFixed(0)}KB)`
              : `${size}px`;
            return (
              <Box key={size} sx={{ mb: 1 }}>
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  startIcon={<Download />}
                  onClick={() => handleDownload(
                    asset.id,
                    `${asset.name.replace(/\.[^.]+$/, '')}_${size}px.webp`,
                    size
                  )}
                  sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
                >
                  {label}
                </Button>
              </Box>
            );
          })}
        </>
      )}

      {(isVideoAsset || isAudioAsset || isPdfAsset || isGlbAsset) && (
        <>
          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 600 }}>
            Download
          </Typography>
          <Button
            size="small"
            variant="outlined"
            fullWidth
            startIcon={<Download />}
            onClick={() => handleDownload(asset.id, asset.name)}
            sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
          >
            Original file ({asset.human_readable_size})
          </Button>
        </>
      )}

      {/* Share Section */}
      <Divider sx={{ my: 2 }} />
      <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 1 }}>
        {isPublic ? <Public color="primary" fontSize="small" /> : <Lock fontSize="small" />}
        Share
      </Typography>

      {isInherited ? (
        // Inherited public item - simple alert with copy link
        <>
          <Alert severity="info" sx={{ mb: 2 }}>
            This item is public because its parent folder is shared.
          </Alert>
          
          {publicUrl && (
            <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Public link
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <TextField
                  value={publicUrl}
                  size="small"
                  fullWidth
                  InputProps={{ readOnly: true }}
                />
                <Tooltip title={copied ? 'Copied!' : 'Copy link'}>
                  <IconButton onClick={handleCopy} size="small" color={copied ? 'success' : 'default'}>
                    <ContentCopy />
                  </IconButton>
                </Tooltip>
              </Box>
              {copied && (
                <Chip
                  size="small"
                  color="success"
                  label="Copied to clipboard"
                  sx={{ mt: 1 }}
                />
              )}
            </Paper>
          )}
        </>
      ) : (
        // Regular share controls
        <>
          <Box sx={{ mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography variant="body2">Public access</Typography>
              <Switch
                checked={isPublic}
                onChange={handleToggleShare}
                disabled={isShareLoading}
              />
            </Box>
            <Typography variant="caption" color="text.secondary">
              {isPublic
                ? 'Anyone with the link can view this item'
                : 'Only logged-in users can access this item'}
            </Typography>
          </Box>

          {isPublic && publicUrl && (
            <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Public link
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <TextField
                  value={publicUrl}
                  size="small"
                  fullWidth
                  InputProps={{ readOnly: true }}
                />
                <Tooltip title={copied ? 'Copied!' : 'Copy link'}>
                  <IconButton onClick={handleCopy} size="small" color={copied ? 'success' : 'default'}>
                    <ContentCopy />
                  </IconButton>
                </Tooltip>
              </Box>
              {copied && (
                <Chip
                  size="small"
                  color="success"
                  label="Copied to clipboard"
                  sx={{ mt: 1 }}
                />
              )}
            </Paper>
          )}
        </>
      )}
    </Box>
  ) : null;

  if (loading) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb}>
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
          <CircularProgress />
        </Box>
      </WorkspaceLayout>
    );
  }

  if (error || !asset) {
    return (
      <WorkspaceLayout breadcrumb={breadcrumb}>
        <Alert severity="error" sx={{ mt: 2 }}>
          {error || 'Asset not found'}
        </Alert>
      </WorkspaceLayout>
    );
  }

  return (
    <WorkspaceLayout breadcrumb={breadcrumb} leftPanel={leftPanel}>
      <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <Typography variant="h5" sx={{ fontWeight: 600, mb: 2, flexShrink: 0 }}>
          {asset.name}
        </Typography>
        {asset.is_image ? (
          <Paper
            sx={{
              p: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 400,
              bgcolor: 'background.default',
              overflow: 'auto',
            }}
          >
            {imageSrc ? (
              <Box
                component="img"
                src={imageSrc}
                alt={asset.name}
                sx={{
                  maxWidth: '100%',
                  maxHeight: 'calc(100dvh - 200px)',
                  objectFit: 'contain',
                  borderRadius: 1,
                }}
              />
            ) : (
              <Typography color="text.secondary">Loading image...</Typography>
            )}
          </Paper>
        ) : isVideoAsset ? (
          <Paper
            sx={{
              p: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 400,
              bgcolor: 'background.default',
              overflow: 'auto',
            }}
          >
            {videoSrc ? (
              <SmartVideoPlayer 
                src={videoSrc} 
                name={asset.name}
                maxHeight="calc(100dvh - 200px)"
                poster={videoPosterSrc || undefined}
              />
            ) : (
              <Typography color="text.secondary">Loading video...</Typography>
            )}
          </Paper>
        ) : isAudioAsset ? (
          <Paper
            sx={{
              p: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 400,
              bgcolor: 'background.default',
              overflow: 'auto',
            }}
          >
            {audioSrc ? (
              <AudioPlayerThemed
                src={audioSrc}
                name={asset.name}
                height={200}
              />
            ) : (
              <Typography color="text.secondary">Loading audio...</Typography>
            )}
          </Paper>
        ) : isPdfAsset ? (
          <Paper
            sx={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              bgcolor: 'background.default',
              overflow: 'auto',
            }}
          >
            <Box
              component="embed"
              src={pdfSrc || `${API_BASE_URL}/assets/${asset.id}/download`}
              type="application/pdf"
              sx={{
                width: '100%',
                minHeight: { xs: '100dvh', sm: '100%' },
                border: 'none',
                borderRadius: 1,
                display: 'block',
              }}
            />
            {/* Dead space to compensate for iOS bottom-bar clipping */}
            <Box sx={{ height: { xs: 200, sm: 0 } }} />
          </Paper>
        ) : isGlbAsset ? (
          <Paper
            sx={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              bgcolor: 'background.default',
              overflow: 'auto',
            }}
          >
            {glbSrc ? (
              <GlbViewer
                src={glbSrc}
                height="calc(100dvh - 200px)"
              />
            ) : (
              <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1 }}>
                <Typography color="text.secondary">Loading 3D model...</Typography>
              </Box>
            )}
          </Paper>
        ) : asset.is_markdown ? (
          loadingContent ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
              <CircularProgress />
            </Box>
          ) : textContent !== null ? (
            <Box sx={{ flex: 1, minHeight: 0 }}>
              <MarkdownEditor
                content={textContent}
                onSave={handleSaveText}
              />
            </Box>
          ) : (
            <Paper sx={{ p: 4, textAlign: 'center', minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Typography color="text.secondary">Failed to load content</Typography>
            </Paper>
          )
        ) : isJsonAsset ? (
          loadingContent ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
              <CircularProgress />
            </Box>
          ) : textContent !== null ? (
            <Box sx={{ flex: 1, minHeight: 0 }}>
              <JsonEditor
                content={textContent}
                onSave={handleSaveText}
              />
            </Box>
          ) : (
            <Paper sx={{ p: 4, textAlign: 'center', minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Typography color="text.secondary">Failed to load content</Typography>
            </Paper>
          )
        ) : (
          <Paper sx={{ p: 4, textAlign: 'center', minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Typography color="text.secondary">
              Preview not available for {asset.mime_type} files
            </Typography>
          </Paper>
        )}
      </Box>
      <Snackbar
        open={!!successMessage}
        autoHideDuration={3000}
        onClose={() => setSuccessMessage(null)}
        message={successMessage}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </WorkspaceLayout>
  );
}

export default function AssetViewerPage() {
  return (
    <ProtectedRoute>
      <AssetViewerContent />
    </ProtectedRoute>
  );
}
