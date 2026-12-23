'use client';

import { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from 'react';
import { API_BASE_URL } from '../services/api';
import { useApp } from './AppContext';

export interface RealtimeActor {
  type?: string;
  id?: string | null;
  name?: string | null;
}

export interface RealtimeEvent {
  event_type: string;
  folder_id?: string | null;
  resource_id?: string | null;
  timestamp?: string;
  payload?: Record<string, any>;
  actor?: RealtimeActor;
  action?: string;
  channel?: string;
  reason?: string;
}

interface WebSocketContextType {
  subscribe: (channel: string, callback: (event: RealtimeEvent) => void) => void;
  unsubscribe: (channel: string, callback: (event: RealtimeEvent) => void) => void;
  isConnected: boolean;
}

export const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined);

const WS_URL = (API_BASE_URL!).replace(/^http/, 'ws') + '/ws/events';

const RECONNECT_DELAY_BASE = 1000;
const MAX_RECONNECT_DELAY = 30000;

/**
 * Client-side mirror of the server event routing.
 * Artifact state events go to artifact:{id}; lifecycle/folder events go to
 * folder:{id}; every event is additionally delivered to global subscribers.
 */
function getEventChannels(event: RealtimeEvent): string[] {
  const channels: string[] = [];
  const add = (channel: string) => {
    if (!channels.includes(channel)) channels.push(channel);
  };

  const eventType = event.event_type || '';
  const folderId = event.folder_id;
  const resourceId = event.resource_id;
  const sourceFolderId = event.payload?.source_folder_id;

  if (eventType.startsWith('artifact.')) {
    if (eventType === 'artifact.created') {
      if (folderId) add(`folder:${folderId}`);
    } else if (eventType === 'artifact.deleted' || eventType === 'artifact.moved') {
      if (resourceId) add(`artifact:${resourceId}`);
      if (folderId) add(`folder:${folderId}`);
    } else {
      if (resourceId) add(`artifact:${resourceId}`);
      else if (folderId) add(`folder:${folderId}`);
    }
  } else if (folderId) {
    add(`folder:${folderId}`);
  }

  if (sourceFolderId && sourceFolderId !== folderId) {
    add(`folder:${sourceFolderId}`);
  }

  if (channels.length === 0) add('global');
  return channels;
}

export function WebSocketProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading: authLoading } = useApp();
  const wsRef = useRef<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const reconnectDelayRef = useRef(RECONNECT_DELAY_BASE);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subscribersRef = useRef<Map<string, Set<(event: RealtimeEvent) => void>>>(new Map());
  const subscribedChannelsRef = useRef<Set<string>>(new Set());

  const closeSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    setIsConnected(false);
  }, []);

  const connect = useCallback(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;

    // Don't connect if already connected or connecting
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    // Clear any pending reconnect timer
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        // Send auth message immediately
        const token = localStorage.getItem('accessToken');
        if (token) {
          ws.send(JSON.stringify({ action: 'auth', token }));
        }
        setIsConnected(true);
        reconnectDelayRef.current = RECONNECT_DELAY_BASE;
        // Re-subscribe to previously subscribed channels
        for (const channel of subscribedChannelsRef.current) {
          ws.send(JSON.stringify({ action: 'subscribe', channel }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as RealtimeEvent;
          const channelsToDispatch = getEventChannels(data);

          const dispatched = new Set<string>();
          for (const channel of channelsToDispatch) {
            dispatched.add(channel);
            const callbacks = subscribersRef.current.get(channel);
            if (callbacks) {
              for (const cb of callbacks) {
                try {
                  cb(data);
                } catch {
                  // ignore
                }
              }
            }
          }

          // Also dispatch every event to global subscribers (once)
          if (!dispatched.has('global')) {
            const globalCallbacks = subscribersRef.current.get('global');
            if (globalCallbacks) {
              for (const cb of globalCallbacks) {
                try {
                  cb(data);
                } catch {
                  // ignore
                }
              }
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        // Only clear the ref if this is the current connection
        if (wsRef.current === ws) {
          wsRef.current = null;
          setIsConnected(false);
        }
        // Don't reconnect after logout
        if (!localStorage.getItem('accessToken')) return;
        // Schedule reconnect
        const delay = reconnectDelayRef.current;
        reconnectDelayRef.current = Math.min(delay * 2, MAX_RECONNECT_DELAY);
        reconnectTimerRef.current = setTimeout(() => {
          connect();
        }, delay);
      };

      ws.onerror = () => {
        // onclose will handle reconnect
      };
    } catch {
      // Schedule reconnect
      const delay = reconnectDelayRef.current;
      reconnectDelayRef.current = Math.min(delay * 2, MAX_RECONNECT_DELAY);
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, delay);
    }
  }, []);

  // Connect when authenticated, disconnect on logout
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      closeSocket();
      return;
    }
    connect();
  }, [authLoading, isAuthenticated, connect, closeSocket]);

  useEffect(() => {
    return () => {
      closeSocket();
    };
  }, [closeSocket]);

  const subscribe = useCallback((channel: string, callback: (event: RealtimeEvent) => void) => {
    const subs = subscribersRef.current;
    let channelSubs = subs.get(channel);
    const isNewChannel = !channelSubs;
    if (!channelSubs) {
      channelSubs = new Set();
      subs.set(channel, channelSubs);
    }
    channelSubs.add(callback);

    if (isNewChannel) {
      subscribedChannelsRef.current.add(channel);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: 'subscribe', channel }));
      }
    }
  }, []);

  const unsubscribe = useCallback((channel: string, callback: (event: RealtimeEvent) => void) => {
    const subs = subscribersRef.current;
    const channelSubs = subs.get(channel);
    if (channelSubs) {
      channelSubs.delete(callback);
      if (channelSubs.size === 0) {
        subs.delete(channel);
        subscribedChannelsRef.current.delete(channel);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ action: 'unsubscribe', channel }));
        }
      }
    }
  }, []);

  return (
    <WebSocketContext.Provider value={{ subscribe, unsubscribe, isConnected }}>
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  const context = useContext(WebSocketContext);
  if (!context) throw new Error('useWebSocket must be used within WebSocketProvider');
  return context;
}
