import React, { useState } from 'react';
import { Shield, X } from 'lucide-react';
import type {
  AppSettings,
  ConnectionStatus,
  ImportProxyUrlResult,
  NetworkDiagnostics,
} from '../../shared/types';
import { NetworkSettingsPanel } from './NetworkSettingsPanel';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { t } from '../../i18n';

interface NetworkModalProps {
  open: boolean;
  settings: AppSettings;
  connectionStatus: ConnectionStatus | null;
  onClose: () => void;
  onSaveAndApply: (next: AppSettings) => Promise<void>;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  onImportFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
}

export const NetworkModal: React.FC<NetworkModalProps> = ({
  open,
  settings,
  connectionStatus,
  onClose,
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
}) => {
  // Esc закрывает окно сети
  useEscapeKey(onClose, open);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveAndApply(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="app-backdrop fixed inset-0 z-[200] bg-black/75 wc-glass flex items-center justify-center p-4">
      <div className="app-dialog w-full max-w-4xl max-h-[90vh] rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Shield className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                {t('main.networkModalTitle')}
              </h2>
              <p className="text-xs text-zinc-400">
                {t('main.networkModalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          <NetworkSettingsPanel
            draft={draft}
            setDraft={setDraft}
            connectionStatus={connectionStatus}
            onSaveAndApply={onSaveAndApply}
            onRunDiagnostics={onRunDiagnostics}
            onImportFromUrl={onImportFromUrl}
          />
        </div>

        <div className="px-6 py-3.5 border-t border-white/[0.07] bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-xs font-medium text-zinc-200 cursor-pointer"
          >
            {t('main.loginShellCancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-9 px-5 rounded-xl wc-accent-btn hover:brightness-110 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            {saving ? t('main.networkModalApplying') : t('main.networkModalSaveAndConnect')}
          </button>
        </div>
      </div>
    </div>
  );
};
