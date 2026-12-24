const ASSET_ID_FROM_SRC = /\/assets\/([0-9a-fA-F-]{36})\/download/;

/**
 * Strip derived metadata (linked_asset_ids) and return the TipTap doc that
 * should be loaded into the editor.
 */
export function normalizeNoteDoc(
  content: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!content || typeof content !== 'object') {
    return { type: 'doc', content: [] };
  }
  const { linked_asset_ids: _linkedAssetIds, ...doc } = content as Record<string, unknown>;
  return doc;
}

/**
 * Derive linked asset IDs from a TipTap doc's image nodes. Supports both the
 * canonical data-asset-id attribute and a fallback parse of src download URLs
 * for agent-authored content that omitted the attribute.
 */
export function extractLinkedAssetIds(
  doc: Record<string, unknown> | null | undefined
): string[] {
  const ids: string[] = [];
  const nodes = (doc as any)?.content;
  if (!Array.isArray(nodes)) return ids;

  const addId = (id: unknown) => {
    if (typeof id === 'string' && id && !ids.includes(id)) {
      ids.push(id);
    }
  };

  const walk = (list: any[]) => {
    for (const node of list) {
      if (!node || typeof node !== 'object') continue;
      if (node.type === 'image') {
        const attrs = node.attrs || {};
        if (attrs['data-asset-id']) {
          addId(attrs['data-asset-id']);
        } else if (typeof attrs.src === 'string') {
          const match = ASSET_ID_FROM_SRC.exec(attrs.src);
          if (match) addId(match[1]);
        }
      }
      if (Array.isArray(node.content)) {
        walk(node.content);
      }
    }
  };

  walk(nodes);
  return ids;
}
