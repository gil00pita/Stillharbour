import { useCallback, useEffect, useRef, useState } from 'react';
import { folderDisplayPath } from '@/utils/folder-display-path';
import type { AssetSummary } from '../../bindings';
import { errorMessage, library, libraryData } from '../../ipc';

type Action =
  | 'recognize_text'
  | 'open_default'
  | 'open_with'
  | 'open_vlc'
  | 'copy_name'
  | 'copy_path'
  | 'print'
  | 'share'
  | 'set_background'
  | 'set_lock_screen';
const name = 'Stillharbour-preview.png';
const type = 'image/png';

function displayFilePath(root: string, relative: string) {
  const separator = root.includes('\\') ? '\\' : '/';
  return root.replace(/[\\/]$/, '') + separator + relative.replaceAll('/', separator);
}

async function printPhoto(encoded: string, current: () => boolean) {
  const photo = new Image();
  photo.src = 'data:image/png;base64,' + encoded;
  await photo.decode();
  if (!current()) return;
  photo.className = 'viewer-print';
  const style = document.createElement('style');
  style.textContent = `
    .viewer-print { display:none }
    @media print {
      body > :not(.viewer-print) { display:none !important }
      body > .viewer-print { display:block; width:100%; height:98vh; object-fit:contain }
    }`;
  const cleanup = () => {
    photo.remove();
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  document.head.append(style);
  document.body.append(photo);
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function useViewerActions(
  asset: AssetSummary,
  edge: number | undefined,
  rootPath: string | undefined,
) {
  const version = asset.rotation?.version ?? 0;
  const id = `${asset.id}:${asset.revision}:${version}`;
  const [pending, setPending] = useState<Action | null>(null);
  const [text, setText] = useState<{ id: string; value: string } | null>(null);
  const [notice, setNotice] = useState<{ id: string; message: string; error: boolean } | null>(
    null,
  );
  const generation = useRef(0);
  const pauseVideo = useRef<(() => void) | null>(null);
  const textOpen = text?.id === id;
  const reset = useCallback(() => {
    generation.current++;
    setText(null);
    setNotice(null);
  }, []);
  useEffect(
    () => () => {
      generation.current++;
    },
    [id],
  );

  async function run(action: Action) {
    if (pending) return;
    const current = generation.current;
    setPending(action);
    setNotice(null);
    try {
      if (action === 'copy_name' || action === 'copy_path') {
        if (action === 'copy_path' && !rootPath)
          throw new Error('The library folder is unavailable.');
        const path =
          action === 'copy_path' && rootPath
            ? displayFilePath(folderDisplayPath(rootPath), asset.relativePath)
            : asset.name;
        await navigator.clipboard.writeText(path);
        if (current === generation.current)
          setNotice({
            id,
            message: action === 'copy_path' ? 'File path copied.' : 'File name copied.',
            error: false,
          });
        return;
      }
      if (action === 'open_vlc') {
        await library({ kind: 'open_video_in_vlc', asset_id: asset.id, revision: asset.revision });
        if (current === generation.current) pauseVideo.current?.();
        return;
      }
      if (!edge) return;
      const request = {
        kind: 'viewer_action' as const,
        key: { assetId: asset.id, revision: asset.revision, edge },
        rotation_version: version,
      };
      if (action === 'recognize_text') {
        setText({ id, value: '' });
        const value = await libraryData({ ...request, action }, 'viewer_text');
        if (current === generation.current) setText({ id, value });
      } else if (action === 'print' || action === 'share') {
        const encoded = await libraryData({ ...request, action: 'preview_png' }, 'viewer_png');
        if (current !== generation.current) return;
        if (action === 'print') await printPhoto(encoded, () => current === generation.current);
        else {
          const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
          await navigator.share({ files: [new File([bytes], name, { type })] });
        }
      } else {
        const result = await library({ ...request, action });
        if (result.kind !== 'done') throw new Error('Could not complete this action.');
        if (
          current === generation.current &&
          (action === 'set_background' || action === 'set_lock_screen')
        )
          setNotice({
            id,
            message: action === 'set_background' ? 'Background updated.' : 'Lock screen updated.',
            error: false,
          });
      }
    } catch (error) {
      if (
        current !== generation.current ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        return;
      if (action === 'recognize_text') setText(null);
      setNotice({ id, message: errorMessage(error), error: true });
    } finally {
      setPending(null);
    }
  }
  return {
    run,
    reset,
    pending,
    pauseVideo,
    textOpen,
    text: textOpen ? text.value : '',
    notice: notice?.id === id ? notice : null,
    canCopy: !!navigator.clipboard?.writeText,
    hasPath: !!rootPath,
    canShare:
      typeof navigator.share === 'function' &&
      !!navigator.canShare?.({ files: [new File([], name, { type })] }),
  };
}

function setNativeFullscreen(enabled: boolean) {
  return libraryData({ kind: 'viewer_fullscreen', enabled }, 'viewer_fullscreen');
}

export function useViewerFullscreen(onError: (error: unknown) => void) {
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  const restore = useRef(false);
  const mounted = useRef(false);
  const report = useRef(onError);
  useEffect(() => {
    report.current = onError;
  }, [onError]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (restore.current) void setNativeFullscreen(false).catch(report.current);
    };
  }, []);
  async function toggle() {
    if (pending) return;
    setPending(true);
    try {
      if (!active) {
        const previous = await setNativeFullscreen(true);
        if (!mounted.current && !previous) await setNativeFullscreen(false);
        else restore.current = !previous;
      } else if (restore.current) {
        await setNativeFullscreen(false);
        restore.current = false;
      }
      setActive(!active);
    } catch (error) {
      report.current(error);
    } finally {
      setPending(false);
    }
  }
  return { active, pending, toggle };
}
