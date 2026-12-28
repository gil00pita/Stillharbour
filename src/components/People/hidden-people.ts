import { useState } from 'react';
import type { Face, Group } from './scan';

// Only the positions the owner chose to hide. Never save a worker's group
// number, which can identify somebody else in a later scan.
function position(face: Face) {
  const { left, top, width, height } = face.region;
  return JSON.stringify([
    face.id,
    face.revision,
    face.rotation?.version ?? 0,
    ...[left, top, width, height].map((n) => Math.round(n * 1e6)),
  ]);
}

export function useHiddenPeople(catalogId?: string | null) {
  const key = catalogId ? 'stillharbour.people.hidden.v1.' + catalogId : null;
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      const stored: unknown = key && JSON.parse(localStorage.getItem(key) ?? '[]');
      return new Set(Array.isArray(stored) ? stored.filter((v) => typeof v === 'string') : []);
    } catch {
      return new Set();
    }
  });
  function update(groups: Group[], hide: boolean) {
    const next = new Set(hidden);
    for (const group of groups)
      for (const face of group.faces) {
        if (hide) next.add(position(face));
        else next.delete(position(face));
      }
    if (key) {
      try {
        if (next.size) localStorage.setItem(key, JSON.stringify([...next]));
        else localStorage.removeItem(key);
      } catch {
        return false;
      }
    }
    setHidden(next);
    return true;
  }
  function partition(groups: Group[], wantHidden: boolean) {
    if (!hidden.size) return wantHidden ? [] : groups;
    return groups.flatMap((group) => {
      const faces = group.faces.filter((face) => hidden.has(position(face)) === wantHidden);
      return faces.length ? [{ ...group, faces }] : [];
    });
  }
  return { update, partition };
}
