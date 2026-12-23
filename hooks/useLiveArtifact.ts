'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { artifactService, Artifact } from '../services/artifacts';
import { ApiError } from '../services/api';
import { useApp } from '../context/AppContext';
import { useWebSocket, RealtimeActor, RealtimeEvent } from '../context/WebSocketContext';

const REFETCH_DEBOUNCE_MS = 150;

export interface ArtifactUpdateInfo {
  actor?: RealtimeActor;
  updatedAt: string;
  receivedAt: number;
}

interface RefetchTrigger {
  actor?: RealtimeActor;
  eventUpdatedAt?: string;
}

/**
 * Parse the server's naive-UTC ISO timestamps into integer microseconds so
 * ordering is exact (JS Date only has millisecond precision).
 */
function parseServerTimestamp(value?: string | null): number {
  if (!value) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/.exec(value);
  if (!match) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed * 1000;
  }
  const [, year, month, day, hour, minute, second, fraction] = match;
  const ms = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  const micros = Number((fraction || '').padEnd(6, '0').slice(0, 6));
  return ms * 1000 + micros;
}

/**
 * Authoritative live state for a single artifact.
 *
 * WebSocket events are invalidation signals only: on artifact state events we
 * coalesce bursts and refetch GET /artifacts/{id}, which is the source of
 * truth. Last write wins; clients always reapply the server snapshot.
 */
export function useLiveArtifact(artifactId: string | undefined) {
  const { subscribe, unsubscribe } = useWebSocket();
  const { user } = useApp();

  const [artifact, setArtifact] = useState<Artifact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<ArtifactUpdateInfo | null>(null);

  const artifactRef = useRef<Artifact | null>(null);
  const userEmailRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const pendingRefetchRef = useRef(false);
  const pendingTriggerRef = useRef<RefetchTrigger | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  userEmailRef.current = user?.email ?? null;

  const fetchArtifact = useCallback(
    async (options: { initial?: boolean; trigger?: RefetchTrigger } = {}) => {
      if (!artifactId) return;
      const seq = ++requestSeqRef.current;
      if (options.initial) setLoading(true);

      try {
        const response = await artifactService.getArtifact(artifactId);
        if (seq !== requestSeqRef.current) return;

        if (response.in_scope === false) {
          artifactRef.current = null;
          setArtifact(null);
          setError('You do not have access to this artifact');
          setLoading(false);
          return;
        }

        const previous = artifactRef.current;
        artifactRef.current = response;
        setArtifact(response);
        setError(null);
        setDeleted(false);

        const changed =
          !previous ||
          parseServerTimestamp(response.updated_at) > parseServerTimestamp(previous.updated_at);

        if (options.trigger && changed) {
          const actor = options.trigger.actor;
          const isSelf =
            actor?.type === 'user' &&
            !!userEmailRef.current &&
            actor.name === userEmailRef.current;
          if (!isSelf) {
            setLastUpdate({
              actor,
              updatedAt: response.updated_at,
              receivedAt: Date.now(),
            });
          }
        }
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        if (err instanceof ApiError && err.status === 404) {
          artifactRef.current = null;
          setArtifact(null);
          setDeleted(true);
          setError(null);
          return;
        }
        if (options.initial) {
          const message = err instanceof Error ? err.message : 'Failed to load artifact';
          setError(message);
        }
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    },
    [artifactId],
  );

  const runRefetch = useCallback(
    async (trigger?: RefetchTrigger) => {
      if (inFlightRef.current) {
        pendingRefetchRef.current = true;
        if (trigger) pendingTriggerRef.current = trigger;
        return;
      }
      inFlightRef.current = true;
      try {
        const activeTrigger = trigger ?? pendingTriggerRef.current ?? undefined;
        pendingTriggerRef.current = null;
        await fetchArtifact({ trigger: activeTrigger });
      } finally {
        inFlightRef.current = false;
        if (pendingRefetchRef.current) {
          pendingRefetchRef.current = false;
          const nextTrigger = pendingTriggerRef.current ?? undefined;
          pendingTriggerRef.current = null;
          void runRefetch(nextTrigger);
        }
      }
    },
    [fetchArtifact],
  );

  const refresh = useCallback(async () => {
    await fetchArtifact();
  }, [fetchArtifact]);

  const markSaved = useCallback(
    (updated: Artifact) => {
      if (!updated || updated.id !== artifactId) return;
      const current = artifactRef.current;
      if (
        current &&
        parseServerTimestamp(updated.updated_at) < parseServerTimestamp(current.updated_at)
      ) {
        return;
      }
      const next: Artifact = current
        ? {
            ...current,
            ...updated,
            in_scope: updated.in_scope ?? current.in_scope,
          }
        : updated;
      artifactRef.current = next;
      setArtifact(next);
    },
    [artifactId],
  );

  // Initial load / artifact switch
  useEffect(() => {
    if (!artifactId) return;
    artifactRef.current = null;
    setArtifact(null);
    setError(null);
    setDeleted(false);
    setLastUpdate(null);
    setLoading(true);
    void fetchArtifact({ initial: true });
  }, [artifactId, fetchArtifact]);

  const handleEvent = useCallback(
    (event: RealtimeEvent) => {
      if (!artifactId) return;
      if (event.action === 'subscribe_denied') return;
      if (event.resource_id && event.resource_id !== artifactId) return;

      if (event.event_type === 'artifact.deleted') {
        if (event.resource_id !== artifactId) return;
        requestSeqRef.current += 1;
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pendingRefetchRef.current = false;
        pendingTriggerRef.current = null;
        artifactRef.current = null;
        setArtifact(null);
        setDeleted(true);
        setError(null);
        setLoading(false);
        return;
      }

      if (!event.event_type?.startsWith('artifact.')) return;
      if (event.event_type === 'artifact.created') return;

      const current = artifactRef.current;
      const eventUpdatedAt =
        typeof event.payload?.updated_at === 'string' ? event.payload.updated_at : undefined;
      // Self-echo / stale event: the local source of truth is already at least
      // as new as the event.
      if (
        eventUpdatedAt &&
        current?.updated_at &&
        parseServerTimestamp(eventUpdatedAt) <= parseServerTimestamp(current.updated_at)
      ) {
        return;
      }

      pendingTriggerRef.current = { actor: event.actor, eventUpdatedAt };
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void runRefetch(pendingTriggerRef.current ?? undefined);
      }, REFETCH_DEBOUNCE_MS);
    },
    [artifactId, runRefetch],
  );

  // Subscribe to artifact state events on the single artifact channel
  useEffect(() => {
    if (!artifactId) return;
    const channel = `artifact:${artifactId}`;
    subscribe(channel, handleEvent);
    return () => {
      unsubscribe(channel, handleEvent);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingTriggerRef.current = null;
      pendingRefetchRef.current = false;
    };
  }, [artifactId, subscribe, unsubscribe, handleEvent]);

  return {
    artifact,
    loading,
    error,
    deleted,
    lastUpdate,
    markSaved,
    refresh,
  };
}
