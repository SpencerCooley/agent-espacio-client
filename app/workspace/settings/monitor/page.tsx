'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  Paper,
  Typography,
  useTheme,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import ProtectedRoute from '../../../../components/auth/ProtectedRoute';
import WorkspaceLayout from '../../../../components/layout/WorkspaceLayout';
import { systemService, SystemMonitorSnapshot, AssetTypeMetric } from '../../../../services/system';
import { useApp } from '../../../../context/AppContext';

function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'Not available';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatUptime(seconds: number | null): string {
  if (seconds === null) return 'Not available';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.75 }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ textAlign: 'right', overflowWrap: 'anywhere' }}>
        {value}
      </Typography>
    </Box>
  );
}

function MonitorSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper sx={{ p: 2, height: '100%' }}>
      <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 1 }}>
        {title}
      </Typography>
      <Divider sx={{ mb: 1 }} />
      {children}
    </Paper>
  );
}

function formatAssetType(kind: string): string {
  if (kind === '3d models') return '3D Models';
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

function AssetTypePieChart({ assets, total }: { assets: AssetTypeMetric[]; total: number }) {
  const theme = useTheme();
  const colors = [
    theme.palette.primary.main,
    theme.palette.secondary.main,
    theme.palette.success.main,
    theme.palette.warning.main,
    theme.palette.info.main,
    theme.palette.error.main,
    theme.palette.primary.dark,
    theme.palette.secondary.dark,
  ];
  const nonEmptyAssets = assets.filter((asset) => asset.size_bytes > 0);
  let startFraction = 0;

  const slicePoint = (fraction: number) => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return { x: 50 + 40 * Math.cos(angle), y: 50 + 40 * Math.sin(angle) };
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 2, mt: 2 }}>
      <svg
        viewBox="0 0 100 100"
        width="170"
        height="170"
        role="img"
        aria-label="Asset storage by file type"
        style={{ flexShrink: 0 }}
      >
        <title>Asset storage by file type</title>
        {nonEmptyAssets.length === 1 ? (
          <circle cx="50" cy="50" r="40" fill={colors[assets.indexOf(nonEmptyAssets[0]) % colors.length]} />
        ) : (
          nonEmptyAssets.map((asset) => {
            const fraction = asset.size_bytes / total;
            const start = slicePoint(startFraction);
            startFraction += fraction;
            const end = slicePoint(startFraction);
            return (
              <path
                key={asset.kind}
                d={`M 50 50 L ${start.x} ${start.y} A 40 40 0 ${fraction > 0.5 ? 1 : 0} 1 ${end.x} ${end.y} Z`}
                fill={colors[assets.indexOf(asset) % colors.length]}
                stroke={theme.palette.background.paper}
                strokeWidth="0.5"
              >
                <title>{`${formatAssetType(asset.kind)}: ${formatBytes(asset.size_bytes)}`}</title>
              </path>
            );
          })
        )}
      </svg>
      <Box sx={{ flex: 1, minWidth: 190 }}>
        {assets.map((asset, index) => (
          <Box key={asset.kind} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5 }}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: colors[index % colors.length], flexShrink: 0 }} />
            <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
              {formatAssetType(asset.kind)}
            </Typography>
            <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
              {formatBytes(asset.size_bytes)} ({((asset.size_bytes / total) * 100).toFixed(1)}%)
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function SystemMonitorContent() {
  const [snapshot, setSnapshot] = useState<SystemMonitorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMonitor = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSnapshot(await systemService.getMonitor());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load system metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonitor();
  }, [loadMonitor]);

  const diskPercent = snapshot && snapshot.disk.total_bytes > 0
    ? (snapshot.disk.used_bytes / snapshot.disk.total_bytes) * 100
    : 0;
  const assetStorageBytes = snapshot?.asset_types.reduce(
    (sum, asset) => sum + asset.size_bytes,
    0
  ) ?? 0;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <IconButton component={Link} href="/workspace/settings" title="Back to Settings">
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h4" color="text.primary" sx={{ flex: 1 }}>
          System Monitor
        </Typography>
        <Button
          variant="outlined"
          startIcon={loading && snapshot ? <CircularProgress size={16} color="inherit" /> : <RefreshIcon />}
          onClick={() => void loadMonitor()}
          disabled={loading}
        >
          Refresh
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {snapshot
          ? `Snapshot collected ${new Date(snapshot.collected_at).toLocaleString()}`
          : 'A snapshot of host resources and application storage.'}
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {loading && !snapshot ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : snapshot ? (
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <MonitorSection title="Host">
              <MetricRow label="CPU cores" value={snapshot.host.cpu_count?.toString() ?? 'Not available'} />
              <MetricRow
                label="Load average (1m / 5m / 15m)"
                value={snapshot.host.load_average?.map((value) => value.toFixed(2)).join(' / ') ?? 'Not available'}
              />
              <MetricRow
                label="Memory used"
                value={`${formatBytes(snapshot.host.memory_used_bytes)} of ${formatBytes(snapshot.host.memory_total_bytes)}`}
              />
              <MetricRow label="Uptime" value={formatUptime(snapshot.host.uptime_seconds)} />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                Reported by the host kernel shared with the application container.
              </Typography>
            </MonitorSection>
          </Grid>

          <Grid item xs={12} md={6}>
            <MonitorSection title="Disk">
              <MetricRow label="Total capacity" value={formatBytes(snapshot.disk.total_bytes)} />
              <MetricRow label="Used" value={formatBytes(snapshot.disk.used_bytes)} />
              <MetricRow label="Available" value={formatBytes(snapshot.disk.available_bytes)} />
              <Box sx={{ mt: 2 }}>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(diskPercent, 100)}
                  color={diskPercent >= 90 ? 'error' : diskPercent >= 75 ? 'warning' : 'primary'}
                  sx={{ height: 8, borderRadius: 1 }}
                />
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                  {diskPercent.toFixed(1)}% used · Storage volume
                </Typography>
              </Box>
            </MonitorSection>
          </Grid>

          <Grid item xs={12} md={6}>
            <MonitorSection title="Asset Storage">
              <MetricRow label="Original asset files" value={formatBytes(assetStorageBytes)} />
              {assetStorageBytes > 0 ? (
                <AssetTypePieChart assets={snapshot.asset_types} total={assetStorageBytes} />
              ) : (
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
                  No assets stored yet
                </Typography>
              )}
            </MonitorSection>
          </Grid>

          <Grid item xs={12} md={6}>
            <MonitorSection title="Database">
              <MetricRow label={snapshot.database.name} value={formatBytes(snapshot.database.size_bytes)} />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, mb: 0.5 }}>
                Largest tables (including indexes)
              </Typography>
              {snapshot.database.tables.map((table) => (
                <MetricRow key={table.name} label={table.name} value={formatBytes(table.size_bytes)} />
              ))}
            </MonitorSection>
          </Grid>
        </Grid>
      ) : null}
    </Box>
  );
}

export default function SystemMonitorPage() {
  const { user } = useApp();

  return (
    <ProtectedRoute requireAdmin>
      <WorkspaceLayout
        showAdminToggle={user?.role === 'admin'}
        breadcrumb={[
          { label: 'Settings', href: '/workspace/settings' },
          { label: 'System Monitor' },
        ]}
      >
        <SystemMonitorContent />
      </WorkspaceLayout>
    </ProtectedRoute>
  );
}
