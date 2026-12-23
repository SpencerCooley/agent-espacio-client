'use client';

import { useEffect, useRef } from 'react';
import { Artifact } from '../services/artifacts';

interface UseArtifactEditorSyncOptions {
  /** Authoritative server snapshot from useLiveArtifact. */
  artifact: Artifact;
  /** False while the editor's local state is not ready to accept snapshots. */
  ready?: boolean;
  /**
   * Replace editor-local state with the server snapshot without triggering a
   * save. Must be idempotent: adapters compare against their last-synced
   * server values and no-op when nothing changed on the server.
   */
  applyRemote: (artifact: Artifact) => void;
}

/**
 * Standard last-write-wins sync contract for all artifact editors.
 *
 * The hook gates on the server's updated_at and invokes applyRemote whenever a
 * new server revision arrives (including the initial ready pass, so adapters
 * must be idempotent). Per-type adapters are responsible for cancelling
 * pending autosave timers and updating their last-saved refs so applying a
 * remote snapshot never writes back to the API.
 */
export function useArtifactEditorSync({
  artifact,
  ready = true,
  applyRemote,
}: UseArtifactEditorSyncOptions) {
  const lastSyncedRef = useRef<{ artifactId: string; updatedAt: string } | null>(null);
  const applyRef = useRef(applyRemote);
  applyRef.current = applyRemote;

  useEffect(() => {
    if (!ready) return;
    const last = lastSyncedRef.current;
    if (
      last &&
      last.artifactId === artifact.id &&
      last.updatedAt === artifact.updated_at
    ) {
      return;
    }
    lastSyncedRef.current = { artifactId: artifact.id, updatedAt: artifact.updated_at };
    applyRef.current(artifact);
  }, [artifact, ready]);
}
