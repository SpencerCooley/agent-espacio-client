import { apiClient } from './api';

export interface ByteMetric {
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
}

export interface AssetTypeMetric {
  kind: string;
  size_bytes: number;
}

export interface DatabaseTableMetric {
  name: string;
  size_bytes: number;
}

export interface SystemMonitorSnapshot {
  collected_at: string;
  disk: ByteMetric;
  asset_types: AssetTypeMetric[];
  database: {
    name: string;
    size_bytes: number;
    tables: DatabaseTableMetric[];
  };
  host: {
    cpu_count: number | null;
    load_average: number[] | null;
    uptime_seconds: number | null;
    memory_total_bytes: number | null;
    memory_used_bytes: number | null;
  };
  container: {
    memory_limit_bytes: number | null;
    memory_used_bytes: number | null;
  };
}

export const systemService = {
  getMonitor: () => apiClient.get<SystemMonitorSnapshot>('/system/monitor'),
};
