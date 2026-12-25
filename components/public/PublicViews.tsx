'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Box, Typography, Paper, Chip, Button, IconButton, Select, MenuItem, FormControl, Drawer, useTheme, useMediaQuery } from '@mui/material';
import { Download as DownloadIcon, Close as CloseIcon, Article as ArticleIcon, Map as MapIcon, Movie as MovieIcon, Description as MarkdownIcon, DataObject as JsonIcon, ContentCopy as CopyIcon, CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import InlineThumbnail from '../workspace/InlineThumbnail';
import GlbViewer from '../workspace/GlbViewer';
import { SmartVideoPlayer } from '../ui/SmartVideoPlayer';
import { AudioPlayerThemed } from '../ui/AudioPlayer';
import { marked } from 'marked';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { highlightCode } from '../../lib/prism-highlight';
import { markdownContentSx } from '../../lib/markdown-styles';
import 'prismjs/themes/prism-tomorrow.css';
import { API_BASE_URL } from '../../services/api';
import {
  getFeatureColor,
  getFeatureFillOpacity,
  getFeatureStrokeWidth,
  getFeatureLineOpacity,
  getFeatureMarkerSize,
  getFeatureMarkerOpacity,
} from '../../lib/map-feature-style';

interface AssetViewProps {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  human_readable_size: string;
  is_image: boolean;
  public_magic_id?: string;
  /** Absolute public download URL (server-provided when available). */
  download_url?: string;
  /** Thumbnail/preview URL (images, video, GLB). */
  thumbnail_url?: string | null;
  /** Markdown preview text (first 300 chars). */
  preview?: string | null;
  // For preview mode - allows authenticated download URLs
  downloadUrl?: string;
}

export function PublicAssetView({
  id,
  name,
  mime_type,
  human_readable_size,
  is_image,
  public_magic_id,
  download_url: serverDownloadUrl,
  thumbnail_url: serverThumbnailUrl,
  preview: serverPreview,
  downloadUrl: customDownloadUrl
}: AssetViewProps) {
  const isImage = is_image;
  const isMarkdown = mime_type === 'text/markdown' || mime_type === 'text/x-markdown';
  const isVideo = mime_type?.startsWith('video/');
  const isAudio = mime_type?.startsWith('audio/');
  const isPdf = mime_type === 'application/pdf';
  const isGlb = mime_type === 'model/gltf-binary';
  const isJson = mime_type === 'application/json';
  const isText = mime_type?.startsWith('text/') && !isMarkdown;

  // Resolve relative backend URLs against API_BASE_URL to avoid http:// leaks
  // from request.base_url behind reverse proxies.
  const resolveApiUrl = (url?: string | null): string => {
    if (!url) return '';
    return url.startsWith('http') || url.startsWith('//') ? url : `${API_BASE_URL}${url}`;
  };

  const downloadUrl = resolveApiUrl(customDownloadUrl || serverDownloadUrl) || `${API_BASE_URL}/public/assets/${public_magic_id || id}/download`;
  const posterUrl = resolveApiUrl(serverThumbnailUrl) || (isVideo ? `${downloadUrl}?size=512` : undefined);

  const [markdownContent, setMarkdownContent] = useState<string | null>(null);
  const [loadingMarkdown, setLoadingMarkdown] = useState(false);
  const [rawContent, setRawContent] = useState<string | null>(null);
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);

  useEffect(() => {
    if (isMarkdown) {
      setLoadingMarkdown(true);
      fetch(downloadUrl)
        .then((res) => res.text())
        .then((text) => {
          setMarkdownContent(text);
        })
        .catch(() => {
          setMarkdownContent(null);
        })
        .finally(() => {
          setLoadingMarkdown(false);
        });
    }
  }, [isMarkdown, downloadUrl]);

  useEffect(() => {
    if (isJson || isText) {
      setLoadingRaw(true);
      fetch(downloadUrl)
        .then((res) => res.text())
        .then((text) => setRawContent(text))
        .catch(() => setRawContent(null))
        .finally(() => setLoadingRaw(false));
    }
  }, [isJson, isText, downloadUrl]);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const res = await fetch(downloadUrl);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = name;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Download failed:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  // Raw text content available for copy (markdown and JSON assets)
  const copyableContent = isMarkdown ? markdownContent : isJson ? rawContent : null;

  const handleCopyContent = async () => {
    if (copyableContent == null) return;
    try {
      await navigator.clipboard.writeText(copyableContent);
    } catch {
      // Fallback for non-secure contexts
      const textarea = document.createElement('textarea');
      textarea.value = copyableContent;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedContent(true);
    setTimeout(() => setCopiedContent(false), 2000);
  };

  return (
    <Box sx={{ p: 3, maxWidth: 1200, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: 'space-between', gap: { xs: 1, sm: 0 }, mb: 3 }}>
        <Typography variant="h5" sx={{ wordBreak: 'break-all' }}>{name}</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexShrink: 0 }}>
          {(isMarkdown || isJson) && (
            <Button
              variant="outlined"
              size="small"
              startIcon={copiedContent ? <CheckCircleIcon /> : <CopyIcon />}
              onClick={handleCopyContent}
              disabled={copyableContent == null}
              color={copiedContent ? 'success' : 'primary'}
            >
              {copiedContent ? 'Copied!' : 'Copy'}
            </Button>
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<DownloadIcon />}
            onClick={handleDownload}
            disabled={isDownloading}
          >
            {isDownloading ? 'Downloading...' : 'Download'}
          </Button>
        </Box>
      </Box>

      {isImage ? (
        <Box
          component="img"
          src={downloadUrl}
          alt={name}
          sx={{ maxWidth: '100%', maxHeight: '80dvh', borderRadius: 2, display: 'block', mx: 'auto' }}
        />
      ) : isPdf ? (
        <Paper sx={{ height: '70dvh', overflow: 'hidden', borderRadius: 2 }}>
          <Box
            component="iframe"
            src={downloadUrl}
            title={name}
            sx={{ width: '100%', height: '100%', border: 'none' }}
          />
        </Paper>
      ) : isVideo ? (
        <SmartVideoPlayer src={downloadUrl} name={name} poster={posterUrl} />
      ) : isAudio ? (
        <AudioPlayerThemed src={downloadUrl} name={name} height={200} />
      ) : isGlb ? (
        <Box
          sx={{
            width: '100%',
            height: '70dvh',
            borderRadius: 2,
            overflow: 'hidden',
            border: '1px solid',
            borderColor: 'divider',
          }}
        >
          <GlbViewer src={downloadUrl} height="100%" />
        </Box>
      ) : isMarkdown ? (
        <Paper sx={{ p: 4 }}>
          {serverPreview && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, fontStyle: 'italic' }}>
              {serverPreview}
            </Typography>
          )}
          {loadingMarkdown ? (
            <Typography color="text.secondary">Loading markdown...</Typography>
          ) : markdownContent !== null ? (
            <Box sx={{ overflowX: 'auto' }}>
              <Box
                className="public-markdown"
                sx={{
                  minWidth: 'fit-content',
                  ...markdownContentSx,
                }}
                dangerouslySetInnerHTML={{ __html: marked.parse(markdownContent) as string }}
              />
            </Box>
          ) : (
            <Typography color="text.secondary">Failed to load markdown content</Typography>
          )}
        </Paper>
      ) : isJson ? (
        <Paper sx={{ p: 3, overflow: 'auto' }}>
          {loadingRaw ? (
            <Typography color="text.secondary">Loading...</Typography>
          ) : rawContent ? (
            <Box
              component="pre"
              sx={{
                fontFamily: 'monospace',
                fontSize: 14,
                lineHeight: 1.5,
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
              dangerouslySetInnerHTML={{
                __html: highlightCode(
                  (() => {
                    try {
                      return JSON.stringify(JSON.parse(rawContent), null, 2);
                    } catch {
                      return rawContent;
                    }
                  })(),
                  name
                ),
              }}
            />
          ) : (
            <Typography color="text.secondary">Failed to load content</Typography>
          )}
        </Paper>
      ) : isText ? (
        <Paper sx={{ p: 3, overflow: 'auto' }}>
          {loadingRaw ? (
            <Typography color="text.secondary">Loading...</Typography>
          ) : rawContent !== null ? (
            <Box
              component="pre"
              sx={{
                fontFamily: 'monospace',
                fontSize: 14,
                lineHeight: 1.5,
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {rawContent.split('\n').slice(0, 100).join('\n')}
              {rawContent.split('\n').length > 100 ? '\n\n... (truncated)' : ''}
            </Box>
          ) : (
            <Typography color="text.secondary">Failed to load content</Typography>
          )}
        </Paper>
      ) : (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          <Typography variant="body1">{mime_type}</Typography>
          <Typography variant="body2" color="text.secondary">
            Size: {human_readable_size}
          </Typography>
        </Paper>
      )}
    </Box>
  );
}

interface NoteViewProps {
  content: any;
  // If true, use authenticated asset URLs instead of public URLs
  isPreview?: boolean;
}

export function NotePublicView({ content, isPreview }: NoteViewProps) {
  const [html, setHtml] = useState('');

  useEffect(() => {
    if (!content) {
      setHtml('<p>Empty note</p>');
      return;
    }

    const nodes = content.content || [];
    const rendered = nodes.map((node: any) => renderNode(node, isPreview)).join('');
    setHtml(rendered);
  }, [content, isPreview]);

  return (
    <Box
      className="public-note-content"
      sx={{
        '& h1': { fontSize: '2em', fontWeight: 700, mb: 2, mt: 3 },
        '& h2': { fontSize: '1.5em', fontWeight: 600, mb: 2, mt: 3 },
        '& h3': { fontSize: '1.25em', fontWeight: 600, mb: 1, mt: 2 },
        '& p': { mb: 1.5, lineHeight: 1.6 },
        '& ul, & ol': { mb: 1.5, pl: 3 },
        '& li': { mb: 0.5 },
        '& blockquote': { borderLeft: '3px solid #ccc', pl: 2, ml: 0, color: 'text.secondary' },
        '& code': { bgcolor: 'rgba(0,0,0,0.05)', px: 0.5, borderRadius: 1, fontFamily: 'monospace' },
        '& pre': { bgcolor: 'rgba(0,0,0,0.05)', p: 2, borderRadius: 2, overflow: 'auto' },
        '& img': {
          width: '100%',
          maxWidth: '100%',
          borderRadius: 1,
          '@media (min-width:900px)': {
            width: '80%',
          },
        },
        '& table': { borderCollapse: 'collapse', width: '100%', mb: 2 },
        '& th, & td': { border: '1px solid #ddd', p: 1, textAlign: 'left' },
        '& th': { bgcolor: 'rgba(0,0,0,0.05)', fontWeight: 600 },
        '& a': { color: 'info.main', textDecoration: 'underline', cursor: 'pointer' },
        '& a:hover': { color: 'info.dark' },
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function renderNode(node: any, isPreview?: boolean): string {
  if (!node) return '';

  const type = node.type;
  const attrs = node.attrs || {};
  const content = node.content || [];
  const marks = node.marks || [];

  let inner = '';
  if (content && Array.isArray(content)) {
    inner = content.map((child: any) => renderNode(child, isPreview)).join('');
  }

  switch (type) {
    case 'doc':
      return inner;
    case 'paragraph':
      const pAlign = attrs.textAlign ? `text-align: ${attrs.textAlign};` : '';
      return pAlign ? `<p style="${pAlign}">${inner}</p>` : `<p>${inner}</p>`;
    case 'heading':
      const level = attrs.level || 1;
      const hAlign = attrs.textAlign ? `text-align: ${attrs.textAlign};` : '';
      return hAlign ? `<h${level} style="${hAlign}">${inner}</h${level}>` : `<h${level}>${inner}</h${level}>`;
    case 'text':
      let text = escapeHtml(node.text || '');
      if (marks && Array.isArray(marks)) {
        let inlineStyles: string[] = [];
        
        marks.forEach((mark: any) => {
          switch (mark.type) {
            case 'bold':
              text = `<strong>${text}</strong>`;
              break;
            case 'italic':
              text = `<em>${text}</em>`;
              break;
            case 'underline':
              text = `<u>${text}</u>`;
              break;
            case 'strike':
              text = `<s>${text}</s>`;
              break;
            case 'code':
              text = `<code>${text}</code>`;
              break;
            case 'link':
              const href = mark.attrs?.href || '#';
              text = `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
              break;
            case 'textStyle':
              if (mark.attrs?.color) {
                inlineStyles.push(`color: ${mark.attrs.color}`);
              }
              break;
            case 'highlight':
              if (mark.attrs?.color) {
                inlineStyles.push(`background-color: ${mark.attrs.color}`);
                inlineStyles.push('padding: 2px 6px');
                inlineStyles.push('border-radius: 4px');
              }
              break;
          }
        });
        
        if (inlineStyles.length > 0) {
          text = `<span style="${inlineStyles.join('; ')};">${text}</span>`;
        }
      }
      return text;
    case 'bulletList':
      return `<ul>${inner}</ul>`;
    case 'orderedList':
      return `<ol>${inner}</ol>`;
    case 'listItem':
      return `<li>${inner}</li>`;
    case 'taskList':
      return `<ul style="list-style: none; padding-left: 0; margin: 0;">${inner}</ul>`;
    case 'taskItem':
      const checked = attrs.checked ? '☑' : '☐';
      const cleanInner = inner.replace(/^<p>/, '').replace(/<\/p>$/, '');
      return `<li style="margin-bottom: 4px; list-style: none; display: flex; align-items: baseline; gap: 0.5em;"><span style="display: inline-block; width: 1.5em; user-select: none; flex-shrink: 0;">${checked}</span><span style="flex: 1;">${cleanInner}</span></li>`;
    case 'codeBlock': {
      const lang = attrs.language || '';
      // Extract raw text from content for syntax highlighting
      let codeText = '';
      const extractText = (nodes: any[]) => {
        for (const n of nodes) {
          if (n.type === 'text') codeText += n.text || '';
          if (n.content && Array.isArray(n.content)) extractText(n.content);
        }
      };
      extractText(content);
      const highlighted = highlightCode(codeText, `file.${lang || 'txt'}`);
      return `<pre style="background: #1e1e1e; color: #d4d4d4; padding: 16px; border-radius: 8px; overflow-x: auto;"><code class="language-${lang}">${highlighted}</code></pre>`;
    }
    case 'blockquote':
      return `<blockquote>${inner}</blockquote>`;
    case 'horizontalRule':
      return '<hr />';
    case 'image':
      // Backend enrichment injects signed_url for preview/public views
      let src = attrs.signed_url || attrs.src || '';
      const alt = escapeHtml(attrs.alt || '');
      // Ensure signed_url is absolute
      if (src.startsWith('/')) {
        src = `${API_BASE_URL}${src}`;
      }
      const align = attrs.textAlign;
      let imgStyle = 'display: block; margin: 8px 0;';
      if (align === 'center') {
        imgStyle = 'display: block; margin: 8px auto;';
      } else if (align === 'right') {
        imgStyle = 'display: block; margin: 8px 0 8px auto;';
      }
      return `<img src="${src}" alt="${alt}" style="${imgStyle}" />`;
    case 'table':
      return `<table>${inner}</table>`;
    case 'tableRow':
      return `<tr>${inner}</tr>`;
    case 'tableCell':
      return `<td>${inner}</td>`;
    case 'tableHeader':
      return `<th>${inner}</th>`;
    default:
      return inner;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

interface Association {
  type: 'artifact' | 'asset';
  id: string;
  name: string;
  kind?: string;
  mime_type?: string;
  is_image?: boolean;
  public_magic_id?: string | null;
}

interface MapViewProps {
  content: any;
  name?: string;
  description?: string;
  // For preview mode - use authenticated URLs
  isPreview?: boolean;
  themeMode?: 'light' | 'dark';
}

const CARTO_VOYAGER_URL = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json';
const CARTO_DARK_MATTER_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const GOOGLE_SATELLITE_STYLE = {
  version: 8 as const,
  sources: {
    satellite: {
      type: 'raster' as const,
      tiles: [
        'https://mt0.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        'https://mt2.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        'https://mt3.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      ],
      tileSize: 256,
      attribution: 'Imagery © Google',
      maxzoom: 22,
    },
  },
  layers: [
    { id: 'satellite', type: 'raster' as const, source: 'satellite', minzoom: 0, maxzoom: 22 },
  ],
};

const OSM_STYLE = {
  version: 8 as const,
  sources: {
    osm: {
      type: 'raster' as const,
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'osm', type: 'raster' as const, source: 'osm', minzoom: 0, maxzoom: 19 },
  ],
};

const MAP_STYLES = [
  { key: 'carto-voyager', label: 'Streets' },
  { key: 'dark-matter', label: 'Dark' },
  { key: 'osm', label: 'OSM' },
  { key: 'google-satellite', label: 'Satellite' },
];

function getStyleUrl(mapStyle: string) {
  switch (mapStyle) {
    case 'google-satellite':
      return GOOGLE_SATELLITE_STYLE;
    case 'dark-matter':
      return CARTO_DARK_MATTER_URL;
    case 'osm':
      return OSM_STYLE;
    case 'carto-voyager':
    default:
      return CARTO_VOYAGER_URL;
  }
}

export function MapPublicView({ content, name, description, isPreview, themeMode }: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const tooltipContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const cleanupRef = useRef<(() => void) | null>(null);
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    x: number;
    y: number;
    name: string;
    description: string;
  }>({ visible: false, x: 0, y: 0, name: '', description: '' });
  const [hoveredFeatureId, setHoveredFeatureId] = useState<string | null>(null);
  const [associationPanel, setAssociationPanel] = useState<{
    open: boolean;
    featureName: string;
    featureDescription: string;
    associations: Association[];
  }>({ open: false, featureName: '', featureDescription: '', associations: [] });
  const cursorRef = useRef<'default' | 'pointer'>('default');
  const currentStyleRef = useRef(content?.style || 'carto-voyager');
  const [viewerStyle, setViewerStyle] = useState(content?.style || 'carto-voyager');

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const closeAssociationPanel = () =>
    setAssociationPanel({ open: false, featureName: '', featureDescription: '', associations: [] });

  const viewport = content?.viewport || {
    latitude: 20,
    longitude: 0,
    zoom: 2,
    pitch: 0,
    bearing: 0,
  };
  const savedStyle = content?.style || 'carto-voyager';

  function getTooltipCoords(clientX: number, clientY: number) {
    const TOOLTIP_W = 280;
    const TOOLTIP_H = 60;
    const clampX = (x: number, w: number) => Math.min(Math.max(x, 8), Math.max(w - TOOLTIP_W - 8, 8));
    const clampY = (y: number, h: number) => Math.min(Math.max(y, 8), Math.max(h - TOOLTIP_H - 8, 8));
    if (!tooltipContainerRef.current) {
      return { x: clampX(clientX, window.innerWidth), y: clampY(clientY, window.innerHeight) };
    }
    const rect = tooltipContainerRef.current.getBoundingClientRect();
    return {
      x: clampX(clientX - rect.left, rect.width),
      y: clampY(clientY - rect.top, rect.height),
    };
  }

  const renderGeoJSON = useCallback((map: maplibregl.Map) => {
    // Clear any existing markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const geojson = content?.geojson;
    if (!geojson?.features?.length) return () => {};

    const points = geojson.features.filter((f: any) => f.geometry?.type === 'Point');
    const linesAndPolygons = geojson.features.filter(
      (f: any) => f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString' || f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon'
    );

    const eventHandlers: { event: string; layerId: string; handler: any }[] = [];

    points.forEach((feature: any) => {
      const coords = feature.geometry.coordinates;
      const color = getFeatureColor(feature);
      const markerSize = getFeatureMarkerSize(feature, 24);
      const markerOpacity = getFeatureMarkerOpacity(feature, 1);
      const borderWidth = Math.max(1, Math.round(markerSize / 12));
      const el = document.createElement('div');
      el.style.width = `${markerSize}px`;
      el.style.height = `${markerSize}px`;
      el.style.cursor = 'pointer';

      const dot = document.createElement('div');
      dot.style.position = 'absolute';
      dot.style.inset = '0';
      dot.style.borderRadius = '50%';
      dot.style.backgroundColor = color;
      dot.style.border = `${borderWidth}px solid white`;
      dot.style.boxShadow = '0 2px 4px rgba(0,0,0,0.3)';
      dot.style.opacity = String(markerOpacity);
      dot.style.pointerEvents = 'none';
      el.appendChild(dot);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([coords[0], coords[1]])
        .addTo(map);
      markersRef.current.push(marker);

      el.addEventListener('mousemove', (e) => {
        const coords = getTooltipCoords(e.clientX, e.clientY);
        setTooltip({
          visible: true,
          x: coords.x,
          y: coords.y,
          name: feature.properties?.name || 'Point',
          description: feature.properties?.description || '',
        });
        if (cursorRef.current !== 'pointer') {
          map.getCanvas().style.cursor = 'pointer';
          cursorRef.current = 'pointer';
        }
        setHoveredFeatureId(feature.id);
      });

      el.addEventListener('mouseleave', () => {
        setTooltip((prev) => ({ ...prev, visible: false }));
        if (cursorRef.current !== 'default') {
          map.getCanvas().style.cursor = '';
          cursorRef.current = 'default';
        }
        setHoveredFeatureId(null);
      });

      el.addEventListener('click', () => {
        const props = feature.properties;
        const rawAssociations = props?.associations;
        const associations: Association[] = rawAssociations
          ? (typeof rawAssociations === 'string' ? JSON.parse(rawAssociations) : rawAssociations)
          : [];
        if (associations.length === 1) {
          const assoc = associations[0];
          const url = isPreview
            ? (assoc.type === 'asset' ? `/workspace/assets/${assoc.id}` : `/workspace/artifacts/${assoc.id}/preview`)
            : `/public/view/${assoc.public_magic_id || assoc.id}`;
          window.open(url, '_blank');
        } else if (associations.length > 1) {
          setAssociationPanel({
            open: true,
            featureName: feature.properties?.name || 'Point',
            featureDescription: feature.properties?.description || '',
            associations,
          });
        }
      });
    });

    linesAndPolygons.forEach((feature: any) => {
      const id = `feature-${feature.id || Math.random().toString(36).substr(2, 9)}`;
      const sourceId = `${id}-source`;

      map.addSource(sourceId, {
        type: 'geojson',
        data: feature,
      });

      const geometryType = feature.geometry?.type;
      const color = getFeatureColor(feature);
      const fillOpacity = getFeatureFillOpacity(feature);
      const lineOpacity = getFeatureLineOpacity(feature);
      const strokeWidth = getFeatureStrokeWidth(feature);

      if (geometryType === 'Polygon' || geometryType === 'MultiPolygon') {
        map.addLayer({
          id: `${id}-fill`,
          type: 'fill',
          source: sourceId,
          paint: {
            'fill-color': color,
            'fill-opacity': fillOpacity,
          },
        });

        map.addLayer({
          id: `${id}-outline`,
          type: 'line',
          source: sourceId,
          paint: {
            'line-color': color,
            'line-width': strokeWidth,
          },
        });
      } else if (geometryType === 'LineString' || geometryType === 'MultiLineString') {
        map.addLayer({
          id: `${id}-line`,
          type: 'line',
          source: sourceId,
          paint: {
            'line-color': color,
            'line-width': strokeWidth,
            'line-opacity': lineOpacity,
          },
        });
      }

      const onFillMove = (e: any) => {
        if (e.features && e.features.length > 0) {
          const f = e.features[0];
          const originalEvent = (e as any).originalEvent as MouseEvent | undefined;
          const coords = originalEvent
            ? getTooltipCoords(originalEvent.clientX, originalEvent.clientY)
            : { x: e.point.x, y: e.point.y };
          setTooltip({
            visible: true,
            x: coords.x,
            y: coords.y,
            name: f.properties?.name || (geometryType === 'Polygon' ? 'Polygon' : 'Line'),
            description: f.properties?.description || '',
          });
          if (cursorRef.current !== 'pointer') {
            map.getCanvas().style.cursor = 'pointer';
            cursorRef.current = 'pointer';
          }
          setHoveredFeatureId(id);
        }
      };
      const onFillLeave = () => {
        setTooltip((prev) => ({ ...prev, visible: false }));
        if (cursorRef.current !== 'default') {
          map.getCanvas().style.cursor = '';
          cursorRef.current = 'default';
        }
        setHoveredFeatureId(null);
      };
      const onFillClick = (e: any) => {
        if (e.features && e.features.length > 0) {
          const f = e.features[0];
          const props = f.properties;
          const rawAssociations = props?.associations;
          const associations: Association[] = rawAssociations
            ? (typeof rawAssociations === 'string' ? JSON.parse(rawAssociations) : rawAssociations)
            : [];
          if (associations.length === 1) {
            const assoc = associations[0];
            const url = isPreview
              ? (assoc.type === 'asset' ? `/workspace/assets/${assoc.id}` : `/workspace/artifacts/${assoc.id}/preview`)
              : `/public/view/${assoc.public_magic_id || assoc.id}`;
            window.open(url, '_blank');
          } else if (associations.length > 1) {
            setAssociationPanel({
              open: true,
              featureName: f.properties?.name || (geometryType === 'Polygon' ? 'Polygon' : 'Line'),
              featureDescription: f.properties?.description || '',
              associations,
            });
          }
        }
      };

      map.on('mousemove', `${id}-fill`, onFillMove);
      map.on('mouseleave', `${id}-fill`, onFillLeave);
      map.on('click', `${id}-fill`, onFillClick);
      eventHandlers.push(
        { event: 'mousemove', layerId: `${id}-fill`, handler: onFillMove },
        { event: 'mouseleave', layerId: `${id}-fill`, handler: onFillLeave },
        { event: 'click', layerId: `${id}-fill`, handler: onFillClick }
      );

      if (geometryType === 'LineString' || geometryType === 'MultiLineString') {
        const onLineMove = (e: any) => {
          if (e.features && e.features.length > 0) {
            const f = e.features[0];
            const originalEvent = (e as any).originalEvent as MouseEvent | undefined;
            const coords = originalEvent
              ? getTooltipCoords(originalEvent.clientX, originalEvent.clientY)
              : { x: e.point.x, y: e.point.y };
            setTooltip({
              visible: true,
              x: coords.x,
              y: coords.y,
              name: f.properties?.name || 'Line',
              description: f.properties?.description || '',
            });
            if (cursorRef.current !== 'pointer') {
              map.getCanvas().style.cursor = 'pointer';
              cursorRef.current = 'pointer';
            }
            setHoveredFeatureId(id);
          }
        };
        const onLineLeave = () => {
          setTooltip((prev) => ({ ...prev, visible: false }));
          if (cursorRef.current !== 'default') {
            map.getCanvas().style.cursor = '';
            cursorRef.current = 'default';
          }
          setHoveredFeatureId(null);
        };
        const onLineClick = (e: any) => {
          if (e.features && e.features.length > 0) {
            const f = e.features[0];
            const props = f.properties;
            const rawAssociations = props?.associations;
            const associations: Association[] = rawAssociations
              ? (typeof rawAssociations === 'string' ? JSON.parse(rawAssociations) : rawAssociations)
              : [];
            if (associations.length === 1) {
              const assoc = associations[0];
              const url = isPreview
                ? (assoc.type === 'asset' ? `/workspace/assets/${assoc.id}` : `/workspace/artifacts/${assoc.id}/preview`)
                : `/public/view/${assoc.public_magic_id || assoc.id}`;
              window.open(url, '_blank');
            } else if (associations.length > 1) {
              setAssociationPanel({
                open: true,
                featureName: f.properties?.name || 'Line',
                featureDescription: f.properties?.description || '',
                associations,
              });
            }
          }
        };

        map.on('mousemove', `${id}-line`, onLineMove);
        map.on('mouseleave', `${id}-line`, onLineLeave);
        map.on('click', `${id}-line`, onLineClick);
        eventHandlers.push(
          { event: 'mousemove', layerId: `${id}-line`, handler: onLineMove },
          { event: 'mouseleave', layerId: `${id}-line`, handler: onLineLeave },
          { event: 'click', layerId: `${id}-line`, handler: onLineClick }
        );
      }
    });

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      eventHandlers.forEach(({ event, layerId, handler }) => {
        map.off(event as any, layerId, handler);
      });
    };
  }, [content, isPreview]);

  // Initial map creation
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: getStyleUrl(savedStyle),
      center: [viewport.longitude, viewport.latitude],
      zoom: viewport.zoom,
      pitch: viewport.pitch,
      bearing: viewport.bearing,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;

    map.once('style.load', () => {
      cleanupRef.current = renderGeoJSON(map);
      currentStyleRef.current = savedStyle;
    });

    return () => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, [content, viewport, savedStyle, renderGeoJSON]);

  // Viewer-driven style switch
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewerStyle === currentStyleRef.current) return;

    const center = map.getCenter();
    const zoom = map.getZoom();
    const pitch = map.getPitch();
    const bearing = map.getBearing();

    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }

    map.once('style.load', () => {
      map.setCenter(center);
      map.setZoom(zoom);
      map.setPitch(pitch);
      map.setBearing(bearing);
      cleanupRef.current = renderGeoJSON(map);
      currentStyleRef.current = viewerStyle;
    });

    map.setStyle(getStyleUrl(viewerStyle));
  }, [viewerStyle, savedStyle, renderGeoJSON]);

  const associationContent = (
    <>
      {/* Panel header */}
      <Box
        sx={{
          px: 2,
          py: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <Box>
          <Typography variant="subtitle2" fontWeight={600}>
            {associationPanel.featureName}
          </Typography>
          {associationPanel.featureDescription && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {associationPanel.featureDescription}
            </Typography>
          )}
          <Typography variant="caption" color="text.secondary">
            {associationPanel.associations.length} linked items
          </Typography>
        </Box>
        <IconButton size="small" onClick={closeAssociationPanel}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      {/* Association list */}
      <Box sx={{ flex: 1, minHeight: 0, minWidth: 0, overflowY: 'auto', overflowX: 'hidden', p: 2, display: 'flex', flexDirection: 'column', gap: 1.5, WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
        {associationPanel.associations.map((assoc: Association) => (
          <Box
            key={assoc.id}
            sx={{
              display: 'flex',
              alignItems: 'stretch',
              gap: 1.5,
              borderRadius: 1,
              overflow: 'hidden',
              border: '1px solid',
              borderColor: 'divider',
              cursor: 'pointer',
              bgcolor: 'background.paper',
              transition: 'box-shadow 0.2s',
              flexShrink: 0,
              '&:hover': { boxShadow: 2, borderColor: 'primary.main' },
            }}
            onClick={() => {
              const url = isPreview
                ? (assoc.type === 'asset' ? `/workspace/assets/${assoc.id}` : `/workspace/artifacts/${assoc.id}/preview`)
                : `/public/view/${assoc.public_magic_id || assoc.id}`;
              window.open(url, '_blank');
            }}
          >
            {/* Thumbnail / Icon */}
            <Box sx={{ width: 120, height: 90, flexShrink: 0, bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <InlineThumbnail
                type={assoc.type}
                id={assoc.id}
                kind={assoc.kind}
                is_image={assoc.is_image}
                public_magic_id={assoc.public_magic_id}
                variant={isPreview ? 'workspace' : 'public'}
                size={120}
              />
              {(assoc.type === 'artifact' || (!assoc.is_image && !assoc.kind?.includes('image') && !assoc.kind?.includes('video'))) && (
                <Box sx={{ color: 'text.secondary', fontSize: 40 }}>
                  {assoc.type === 'artifact' ? (
                    assoc.kind === 'note' ? <ArticleIcon fontSize="large" /> :
                    assoc.kind === 'map' ? <MapIcon fontSize="large" /> :
                    <ArticleIcon fontSize="large" />
                  ) : (
                    assoc.kind?.includes('video') ? <MovieIcon fontSize="large" /> :
                    assoc.kind?.includes('markdown') ? <MarkdownIcon fontSize="large" /> :
                    assoc.kind?.includes('json') ? <JsonIcon fontSize="large" /> :
                    <ArticleIcon fontSize="large" />
                  )}
                </Box>
              )}
            </Box>

            {/* Info */}
            <Box sx={{ flex: 1, py: 1, pr: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 0 }}>
              <Typography variant="subtitle2" fontWeight={600}>
                {assoc.name}
              </Typography>
              <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}>
                <Chip label={assoc.type} size="small" color={assoc.type === 'artifact' ? 'primary' : 'secondary'} sx={{ fontSize: '0.7rem', height: 22 }} />
                {assoc.kind && (
                  <Chip label={assoc.kind} size="small" variant="outlined" sx={{ fontSize: '0.7rem', height: 22 }} />
                )}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
    </>
  );

  return (
    <Box ref={tooltipContainerRef} sx={{ width: '100%', flex: 1, minHeight: 0, minWidth: 0, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <Box ref={mapContainerRef} sx={{ flex: 1, minHeight: 0, width: '100%', position: 'relative', zIndex: 1 }} />
      
      {/* Name and description card */}
      {(name || description) && (
        <Box
          sx={{
            position: 'absolute',
            top: 16,
            left: 16,
            zIndex: 1000,
            bgcolor: 'background.paper',
            borderRadius: 1,
            px: 2,
            py: 1,
            boxShadow: 2,
            maxWidth: 400,
          }}
        >
          {name && (
            <Typography variant="h6" sx={{ fontWeight: 600, mb: description ? 0.5 : 0 }}>
              {name}
            </Typography>
          )}
          {description && (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {description}
            </Typography>
          )}
        </Box>
      )}
      
      {/* Hover tooltip */}
      {tooltip.visible && (
        <Box
          sx={{
            position: 'absolute',
            left: tooltip.x,
            top: tooltip.y,
            zIndex: 1001,
            bgcolor: 'rgba(0,0,0,0.85)',
            color: '#fff',
            borderRadius: 1,
            px: 1.5,
            py: 1,
            boxShadow: 3,
            maxWidth: 280,
            pointerEvents: 'none',
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: tooltip.description ? 0.5 : 0 }}>
            {tooltip.name}
          </Typography>
          {tooltip.description && (
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.8)', lineHeight: 1.4 }}>
              {tooltip.description}
            </Typography>
          )}
        </Box>
      )}

      {/* Style switcher — compact select dropdown */}
      <Box
        sx={{
          position: 'fixed',
          bottom: 24,
          left: 24,
          zIndex: 9999,
        }}
      >
        <Paper
          sx={{
            borderRadius: 1,
            boxShadow: 2,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
            px: 1.5,
            py: 1,
          }}
        >
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <Select
              value={viewerStyle}
              onChange={(e) => setViewerStyle(e.target.value)}
              displayEmpty
              variant="standard"
              MenuProps={{
                anchorOrigin: { vertical: 'top', horizontal: 'left' },
                transformOrigin: { vertical: 'bottom', horizontal: 'left' },
                PaperProps: {
                  sx: { mb: 1 },
                },
              }}
              sx={{
                fontSize: '0.8rem',
                fontWeight: 500,
                '&:before': { borderBottom: 'none' },
                '&:after': { borderBottom: 'none' },
                '&:hover:not(.Mui-disabled):before': { borderBottom: 'none' },
              }}
            >
              {MAP_STYLES.map((s) => (
                <MenuItem key={s.key} value={s.key} sx={{ fontSize: '0.8rem' }}>
                  {s.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Paper>
      </Box>

      {/* Association panel (desktop overlay) */}
      {associationPanel.open && !isMobile && (
        <Box
          sx={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: 320,
            zIndex: 1002,
            bgcolor: 'background.paper',
            borderLeft: '1px solid',
            borderColor: 'divider',
            boxShadow: '-4px 0 12px rgba(0,0,0,0.15)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            minHeight: 0,
            height: '100%',
          }}
        >
          {associationContent}
        </Box>
      )}

      {/* Mobile association drawer */}
      <Drawer
        anchor="right"
        open={associationPanel.open && isMobile}
        onClose={closeAssociationPanel}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            width: 320,
            maxWidth: '85vw',
            bgcolor: 'background.paper',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            height: '100%',
          },
        }}
      >
        {associationContent}
      </Drawer>
    </Box>
  );
}
