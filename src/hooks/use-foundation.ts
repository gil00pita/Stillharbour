import { readSetup, saveSetup, type SetupService } from '@/utils/setup-preferences';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DirectorySelection,
  FoundationStatus,
  LibraryStatus,
  RootMode,
  ScanFilter,
} from '../bindings';
import {
  createLibrary,
  errorMessage,
  getStatus,
  importLibrary,
  library,
  libraryData,
  pickDirectory,
} from '../ipc';

export function useFoundation() {
  const [foundation, setFoundation] = useState<FoundationStatus | null>(null);
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  const [selected, setSelected] = useState<(DirectorySelection & { importReadOnly?: true }) | null>(
    null,
  );
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<SetupService[]>([]);
  const [openBackup, setOpenBackup] = useState(false);
  const [created, setCreated] = useState(false);
  const [importedId, setImportedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const statusRequest = useRef(0);
  const showError = useCallback((error: unknown) => setError(errorMessage(error)), []);
  const reconnect = useCallback(() => {
    setError(null);
    setLoading(true);
    setAttempt((value) => value + 1);
  }, []);
  const refresh = useCallback(async () => {
    const request = ++statusRequest.current;
    const value = await libraryData({ kind: 'status' }, 'status');
    if (request === statusRequest.current) setStatus(value);
  }, []);
  useEffect(() => {
    let active = true;
    const request = ++statusRequest.current;
    Promise.all([getStatus(), libraryData({ kind: 'status' }, 'status')])
      .then(([foundation, status]) => {
        if (active) {
          const key = 'stillharbour.open-backup.' + foundation.catalogId;
          try {
            if (status.roots.length && localStorage.getItem(key) === 'true') {
              localStorage.removeItem(key);
              setOpenBackup(true);
            }
          } catch {
            // A preference store failure must not prevent opening the catalog.
          }
          setPending(readSetup(foundation.catalogId).pending ?? []);
          setFoundation(foundation);
          if (request === statusRequest.current) setStatus(status);
          setLoading(false);
        }
      })
      .catch((error) => {
        if (active) {
          showError(error);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [attempt, showError]);
  useEffect(() => {
    if (!foundation) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const request = ++statusRequest.current;
      try {
        const value = await libraryData({ kind: 'status' }, 'status');
        if (active && request === statusRequest.current) setStatus(value);
      } catch (error) {
        if (active && request === statusRequest.current) {
          setStatus((current) => {
            if (!current) return current;
            const next = { ...current };
            delete next.backupActive;
            delete next.folderSyncActive;
            return next;
          });
          showError(error);
        }
      }
      if (active) timer = setTimeout(() => void poll(), 1500);
    }
    timer = setTimeout(() => void poll(), 1500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [foundation, showError]);
  // Consume a one-shot request before dispatch so a restart cannot replay it.
  function takeService(service: SetupService) {
    if (!foundation) return false;
    const setup = readSetup(foundation.catalogId);
    if (!setup.pending?.includes(service)) return false;
    const remaining = setup.pending.filter((item) => item !== service);
    try {
      saveSetup(foundation.catalogId, { ...setup, pending: remaining });
      setPending(remaining);
      return true;
    } catch (cause) {
      showError(cause);
      return false;
    }
  }
  async function chooseFolder(relinkId?: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const create = Boolean(foundation?.librarySetupRequired && !relinkId);
      const value = await pickDirectory(create);
      if (value && relinkId) {
        await library({ kind: 'relink', root_id: relinkId, selection_id: value.id });
        await refresh();
        setNotice('Folder relinked. Reconciliation is running.');
      } else if (value) {
        setSelected(create ? value : { ...value, importReadOnly: true });
        setSettingsId(null);
        setNotice('Folder selected. Its contents have not been scanned.');
      } else setNotice('Selection canceled. Your previous selection is unchanged.');
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  async function create(
    label: string,
    filter: ScanFilter,
    layout: string,
    commit: (id: string) => void,
  ) {
    if (!selected || !foundation?.librarySetupRequired || busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createLibrary({
        kind: 'create_library',
        selection_id: selected.id,
        label,
        filter,
        layout,
      });
      setCreated(true);
      commit(id);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  async function addExistingLibrary(onAdded: () => void) {
    if (busy || !foundation || selected) return;
    setBusy(true);
    setError(null);
    try {
      const id = await importLibrary();
      if (!id) return;
      setFoundation({ ...foundation, librarySetupRequired: false });
      setImportedId(id);
      onAdded();
      await refresh();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  async function save(label: string, _mode: RootMode, filter: ScanFilter) {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await library({
        kind: 'save_and_scan',
        selection_id: selected.id,
        label,
        mode: 'referenced',
        filter,
      });
      await refresh();
      setSelected(null);
      setSettingsId(null);
      setNotice('Scan started. Originals stay unchanged.');
    } catch (error) {
      showError(error);
      await refresh().catch(showError);
    } finally {
      setBusy(false);
    }
  }
  async function rescan(rootId: string, mode: RootMode, filter: ScanFilter) {
    setBusy(true);
    setError(null);
    try {
      await library({ kind: 'update_mode', root_id: rootId, mode });
      await library({ kind: 'scan', root_id: rootId, filter });
      if (importedId === rootId) setImportedId(null);
      await refresh();
      setNotice('Scan started. Originals stay unchanged.');
    } catch (error) {
      await refresh().catch(showError);
      throw error;
    } finally {
      setBusy(false);
    }
  }
  return {
    foundation,
    status,
    selected,
    setSelected,
    settingsId,
    setSettingsId,
    loading,
    busy,
    error,
    setError,
    notice,
    showError,
    refresh,
    chooseFolder,
    openBackup,
    pending,
    takeService,
    created,
    importedId,
    addExistingLibrary,
    create,
    save,
    rescan,
    reconnect,
  };
}
