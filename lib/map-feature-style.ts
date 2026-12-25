export function getFeatureColor(feature: any, fallback = '#1976d2'): string {
  return feature?.properties?.style?.color || fallback;
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export function getFeatureFillOpacity(feature: any, fallback = 0.3): number {
  return clampUnit(feature?.properties?.style?.fillOpacity, fallback);
}

export function getFeatureLineOpacity(feature: any, fallback = 1): number {
  return clampUnit(feature?.properties?.style?.lineOpacity, fallback);
}

export function getFeatureMarkerOpacity(feature: any, fallback = 1): number {
  return clampUnit(feature?.properties?.style?.markerOpacity, fallback);
}

export function getFeatureStrokeWidth(feature: any, fallback = 2): number {
  const value = feature?.properties?.style?.strokeWidth;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, value);
}

export function getFeatureMarkerSize(feature: any, fallback: number): number {
  const value = feature?.properties?.style?.markerSize;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(96, Math.max(8, value));
}
