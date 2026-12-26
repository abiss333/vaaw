import { removeProxyProfile } from '../../shared/proxyProfiles';
import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Eye,
  EyeOff,
  Link2,
  Plus,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { inspectProxyProfileInput, UTLS_FINGERPRINTS } from '../../shared/proxyParser';
import { profileServerHostForExclusion } from '../../shared/dpiConflict';
import { t } from '../../i18n';
import type {
  AppSettings,
  ConnectionStatus,
  ImportProxyUrlResult,
  NetworkDiagnostics,
  ProxyMode,
  ProxyProfile,
} from '../../shared/types';
import { Tooltip } from './Tooltip';
import { Segmented } from './Segmented';

interface NetworkSettingsPanelProps {
  draft: AppSettings;
  setDraft: React.Dispatch<React.SetStateAction<AppSettings>>;
  connectionStatus: ConnectionStatus | null;
  onSaveAndApply: (next: AppSettings) => Promise<void>;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  onImportFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
  /** Переход к разделу помощи в диагностике («О приложении»). */
  onOpenConnectionHelp?: () => void;
}

const MODE_OPTIONS: Array<{ id: ProxyMode; labelKey: 'network.modeProvider' | 'network.modeSocksHttp' | 'network.modeDirect' }> = [
  { id: 'singbox-uri', labelKey: 'network.modeProvider' },
  { id: 'proxy', labelKey: 'network.modeSocksHttp' },
  { id: 'direct', labelKey: 'network.modeDirect' },
];

export const NetworkSettingsPanel: React.FC<NetworkSettingsPanelProps> = ({
  draft,
  setDraft,
  connectionStatus,
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
  onOpenConnectionHelp,
}) => {
  const [diagnosing, setDiagnosing] = useState(false);
  // Пока проверка идёт (или данных ещё нет), чип нейтральный — не красный/зелёный по старому результату.
  const diagChipState = (ok?: boolean): 'ok' | 'fail' | 'pending' =>
    diagnosing || ok === undefined ? 'pending' : ok ? 'ok' : 'fail';
  const [diagResult, setDiagResult] = useState<NetworkDiagnostics | null>(
    connectionStatus?.diagnostics || null
  );
  const [showLogs, setShowLogs] = useState(false);
  // Черновик выбора отпечатка uTLS: применяется только по кнопке «Применить и проверить».
  const [fpDraft, setFpDraft] = useState('');
  const [hostCopied, setHostCopied] = useState(false);
  // Ссылка провайдера — учётные данные: по умолчанию скрыта, как пароль.
  const [uriVisible, setUriVisible] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importInput, setImportInput] = useState('');
  const [importing, setImporting] = useState(false);
  // Профили из ссылки/подписки с отключённой проверкой сертификата ждут явного согласия.
  const [pendingInsecureImport, setPendingInsecureImport] = useState<{
    target: string;
    res: ImportProxyUrlResult;
  } | null>(null);
  const [importMessage, setImportMessage] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  React.useEffect(() => {
    setDiagResult(connectionStatus?.diagnostics || null);
  }, [connectionStatus?.diagnostics]);

  const activeProfile = useMemo(
    () => draft.profiles.find((p) => p.id === draft.activeProfileId) || draft.profiles[0],
    [draft]
  );

  const parsedSummary = useMemo(
    () => (activeProfile ? inspectProxyProfileInput(activeProfile) : { valid: false }),
    [activeProfile]
  );

  React.useEffect(() => {
    setFpDraft(activeProfile?.utlsFingerprint ?? '');
  }, [activeProfile?.id, activeProfile?.utlsFingerprint]);

  const fpEffective = activeProfile?.utlsFingerprint ?? (parsedSummary.valid ? parsedSummary.fp : undefined);
  const showFpPicker = Boolean(
    parsedSummary.valid && (parsedSummary.protocol === 'vless' || parsedSummary.protocol === 'trojan')
  );
  const showRealityHandshakeHint = Boolean(
    parsedSummary.valid && parsedSummary.security === 'reality' && (connectionStatus?.handshakeFailures ?? 0) >= 2
  );
  const exclusionHost = useMemo(
    () => (activeProfile ? profileServerHostForExclusion(activeProfile) : null),
    [activeProfile]
  );
  const conflictSources = connectionStatus?.dpiConflict?.sources ?? [];

  const handleCopyExclusionHost = async () => {
    if (!exclusionHost) return;
    try {
      await navigator.clipboard.writeText(exclusionHost);
      setHostCopied(true);
      window.setTimeout(() => setHostCopied(false), 2000);
    } catch {
      // Буфер обмена недоступен — молча оставляем как есть.
    }
  };

  // Эффективный SNI — это IP-литерал (и проверка сертификата включена): у большинства
  // серверов нет IP SAN, поэтому TLS-рукопожатие заведомо упадёт. Безопаснее домена не выдумать,
  // поэтому честно подсказываем, что делать.
  const effectiveSni = parsedSummary.valid ? (parsedSummary.sni ?? parsedSummary.server) : undefined;
  const sniLooksLikeIp = effectiveSni ? /^\d{1,3}(\.\d{1,3}){3}$/.test(effectiveSni) || effectiveSni.includes(':') : false;
  const showIpSniHint = Boolean(
    parsedSummary.valid && !parsedSummary.insecure && sniLooksLikeIp
  );

  // Reality + не-TCP транспорт: такая пара детерминированно не подключается.
  const realityWrongTransport = Boolean(
    parsedSummary.valid
    && 'transport' in parsedSummary && parsedSummary.transport
    && parsedSummary.transport !== 'tcp'
    && 'security' in parsedSummary && parsedSummary.security === 'reality'
  );

  // Разбор последних строк лога sing-box — объясняем известные фатальные ошибки.
  const singBoxLogHint = useMemo(() => {
    const lines = connectionStatus?.logs;
    if (!lines?.length) return null;
    const text = lines.join('\n').toLowerCase();
    if (text.includes('reality verification failed')) {
      return { titleKey: 'network.hintRealityTitle' as const, stepKeys: [
        'network.hintRealityStep1',
        'network.hintRealityStep2',
        'network.hintRealityStep3',
        'network.hintRealityStep4',
        'network.hintRealityStep5',
      ] as const };
    }
    if (text.includes('ip sans') || text.includes('x509') || text.includes('certificate')) {
      return { titleKey: 'network.hintCertTitle' as const, stepKeys: [
        'network.hintCertStep1',
        'network.hintCertStep2',
        'network.hintCertStep3',
      ] as const };
    }
    if (text.includes('record header too large') || text.includes('handshake failure')) {
      return { titleKey: 'network.hintHandshakeTitle' as const, stepKeys: [
        'network.hintHandshakeStep1',
        'network.hintHandshakeStep2',
      ] as const };
    }
    return null;
  }, [connectionStatus?.logs]);

  // Дискретные действия (выбор профиля, чекбоксы, добавление/удаление, импорт) сразу
  // сохраняются и применяются — как остальные тумблеры настроек. Текстовые поля
  // остаются в черновике до «Сохранить и применить» (учёт щадящего поведения прокси).
  const persist = (next: AppSettings) => {
    setDraft(next);
    void onSaveAndApply(next);
  };

  const selectProfile = (id: string) => {
    if (id === draft.activeProfileId) return;
    persist({ ...draft, activeProfileId: id });
  };

  if (!activeProfile) return null;

  const updateActiveProfile = (patch: Partial<ProxyProfile>) => {
    setDraft((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p)),
    }));
  };

  // Дискретные правки профиля (совместимость, отпечаток) сохраняются и применяются сразу.
  const persistProfilePatch = (patch: Partial<ProxyProfile>) => {
    persist({
      ...draft,
      profiles: draft.profiles.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p)),
    });
  };

  const addProfile = () => {
    const id = `profile-${Date.now()}`;
    const nextProfile: ProxyProfile = {
      id,
      name: t('network.serverNodeName', { n: draft.profiles.length + 1 }),
      mode: 'singbox-uri',
      proxyUrl: 'socks5://127.0.0.1:10808',
      uri: '',
      localPort: 17890,
    };
    persist({
      ...draft,
      activeProfileId: id,
      profiles: [...draft.profiles, nextProfile],
    });
    setImportOpen(false);
  };

  const deleteProfile = (id: string) => persist(removeProxyProfile(draft, id));

  const applyImportedProfiles = (target: string, res: ImportProxyUrlResult) => {
    const filtered =
      res.sourceType === 'subscription'
        ? draft.profiles.filter((p) => p.subscriptionUrl !== target)
        : draft.profiles;
    persist({
      ...draft,
      activeProfileId: res.profiles[0].id,
      profiles: [...filtered, ...res.profiles],
    });
    setImportInput('');
    setImportOpen(false);
    setImportMessage({
      text: `${t('network.importedCount', { count: res.importedCount })}${
        res.subscriptionTitle ? ` (${res.subscriptionTitle})` : ''
      }`,
    });
  };

  const handleImportSubmit = async (urlOverride?: string) => {
    const target = (urlOverride ?? importInput).trim();
    if (!target) return;
    setImporting(true);
    setImportMessage(null);
    try {
      const res = await onImportFromUrl(target);
      if (!res.profiles?.length) throw new Error(t('network.subscriptionEmpty'));
      const hasInsecure = res.profiles.some((p) => {
        const uri = p.uri || '';
        return /(?:^|[?&#])(allowInsecure|insecure)=1(?:&|#|$)/.test(uri) || /allowInsecure%3D1/i.test(uri);
      });
      if (hasInsecure) {
        setPendingInsecureImport({ target, res });
        return;
      }
      applyImportedProfiles(target, res);
    } catch (err) {
      setImportMessage({
        text: err instanceof Error ? err.message : String(err),
        isError: true,
      });
    } finally {
      setImporting(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setImportInput(clip);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDiagnose = async () => {
    setDiagnosing(true);
    try {
      await onSaveAndApply(draft);
      const res = await onRunDiagnostics();
      setDiagResult(res);
    } finally {
      setDiagnosing(false);
    }
  };

  const getBadgeForProfile = (p: ProxyProfile): string => {
    if (p.mode === 'direct') return 'Direct';
    if (p.mode === 'proxy') return 'Proxy';
    return t('network.badgeNode');
  };

  return (
    <div className="@container">
    <div className="flex flex-col @[700px]:flex-row gap-5 min-h-0">
      {/* Left sidebar: Connections */}
      <aside className="glass w-full @[700px]:w-72 shrink-0 rounded-2xl p-4 flex flex-col gap-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {t('network.connectionsCount', { count: draft.profiles.length })}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 max-h-56 @[700px]:max-h-[340px] pr-1">
          {draft.profiles.map((prof) => {
            const selected = prof.id === activeProfile.id;
            const isLiveActive =
              connectionStatus?.state === 'connected' && draft.activeProfileId === prof.id;
            return (
              <div
                key={prof.id}
                onClick={() => selectProfile(prof.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition cursor-pointer ${
                  selected
                    ? 'wc-accent-soft-bg wc-accent-border text-white'
                    : 'bg-transparent border-transparent hover:bg-white/[0.05] text-zinc-300'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isLiveActive ? 'bg-emerald-400' : selected ? 'wc-accent-bg' : 'bg-zinc-600'
                      }`}
                    />
                    <span className="text-xs font-medium leading-snug break-words">{prof.name}</span>
                  </div>
                  <div className="text-[10px] text-zinc-300 mt-0.5 pl-3.5 flex items-center gap-1.5">
                    <span>{getBadgeForProfile(prof)}</span>
                    {prof.subscriptionUrl && <span>· {t('network.subscriptionBadge')}</span>}
                  </div>
                </div>

                {draft.profiles.length > 1 && (
                  <Tooltip label={t('network.deleteProfile')}><button aria-label={t('network.deleteProfile')}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteProfile(prof.id);
                    }}
                    className="p-1 rounded text-[color:var(--text-muted)] hover:text-rose-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                   
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button></Tooltip>
                )}
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-white/[0.06] space-y-2">
          <button
            type="button"
            onClick={() => {
              setImportOpen((v) => !v);
              setImportMessage(null);
            }}
            className="w-full h-9 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            {t('network.importFromUrl')}
          </button>

          <button
            type="button"
            onClick={addProfile}
            className="glass-inset w-full h-8 px-3 rounded-xl hover:bg-[rgba(255,255,255,0.06)] text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('network.emptyProfile')}
          </button>
        </div>
      </aside>

      {/* Right pane: Import + Profile Editor + Diagnostics + Preferences */}
      <div className="flex-1 min-w-0 space-y-4">
        {importOpen && (
          <div className="p-4 rounded-2xl bg-emerald-500/[0.07] border border-emerald-500/25 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-white">
                  {t('network.addByUrlTitle')}
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {t('network.importDescPre')}<code className="text-zinc-300">https://...</code>{t('network.importDescMid')}<code className="text-zinc-300">hysteria2://</code>/<code className="text-zinc-300">hy2://</code>{t('network.importDescPost')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label={t('network.closeImport')}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={2}
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder={t('network.importPlaceholder')}
              className="glass-inset w-full p-2.5 rounded-xl text-xs font-mono text-white placeholder:text-[color:var(--text-muted)] focus:border-emerald-500/60 outline-none resize-none"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handlePasteClipboard()}
                className="glass-inset h-8 px-3 rounded-lg hover:bg-[rgba(255,255,255,0.06)] text-[11px] font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                {t('network.pasteFromClipboard')}
              </button>

              <button
                type="button"
                disabled={importing || !importInput.trim()}
                onClick={() => void handleImportSubmit()}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
              >
                {importing ? t('network.importingShort') : t('network.addByUrl')}
              </button>
            </div>
          </div>
        )}

        {pendingInsecureImport && (
          <div className="p-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/30 space-y-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <h3 className="text-xs font-semibold text-amber-100">
                  {t('network.insecureTitle')}
                </h3>
                <p className="text-[11px] text-amber-200/90 mt-1 leading-relaxed">
                  {t('network.insecureBodyPre')}{' '}
                  <code className="text-amber-100">allowInsecure</code>{t('network.insecureBodyMid')}{' '}
                  <code className="text-amber-100">insecure=1</code>{t('network.insecureBodyPost')}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingInsecureImport(null)}
                className="glass-inset h-8 px-3 rounded-xl hover:bg-[rgba(0,0,0,0.34)] text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                {t('network.doNotUse')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingInsecureImport;
                  setPendingInsecureImport(null);
                  applyImportedProfiles(pending.target, pending.res);
                }}
                className="h-8 px-3 rounded-xl bg-amber-500/80 hover:bg-amber-500 border border-amber-400/50 text-[11px] font-semibold text-black cursor-pointer"
              >
                {t('network.useAnyway')}
              </button>
            </div>
          </div>
        )}

        {importMessage && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
              importMessage.isError
                ? 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
            }`}
          >
            {importMessage.isError ? (
              <XCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{importMessage.text}</span>
          </div>
        )}

        {/* Selected Profile Editor */}
        <div className="glass p-4 rounded-2xl space-y-4">
          <div className="flex flex-col @[640px]:flex-row @[640px]:items-end justify-between gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-zinc-400 mb-1" htmlFor="connection-name-input">
                {t('network.connectionName')}
              </label>
              <input
                id="connection-name-input"
                type="text"
                value={activeProfile.name}
                onChange={(e) => updateActiveProfile({ name: e.target.value })}
                className="glass-inset w-full h-9 px-3 rounded-xl text-xs text-white wc-accent-focus outline-none"
              />
            </div>

            {activeProfile.subscriptionUrl && (
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportSubmit(activeProfile.subscriptionUrl)}
                className="glass-inset h-9 px-3 rounded-xl hover:bg-[rgba(255,255,255,0.06)] text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
                {t('network.refreshSubscription')}
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              {t('network.routingType')}
            </label>
            <Segmented
              label={t('network.routingType')}
              value={activeProfile.mode}
              onChange={(mode) =>
                persist({
                  ...draft,
                  profiles: draft.profiles.map((p) => (p.id === activeProfile.id ? { ...p, mode } : p)),
                })
              }
              options={MODE_OPTIONS.map((opt) => ({ value: opt.id, label: t(opt.labelKey) }))}
            />
          </div>

          {activeProfile.mode === 'singbox-uri' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1" htmlFor="vless-uri-input">
                  {t('network.providerLinkLabel')}
                </label>
                <div className="relative">
                  <input
                    id="vless-uri-input"
                    type={uriVisible ? 'text' : 'password'}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={activeProfile.uri}
                    onChange={(e) => updateActiveProfile({ uri: e.target.value })}
                    placeholder={t('network.providerLinkPlaceholder')}
                    className="glass-inset w-full h-11 pl-3 pr-11 rounded-xl text-xs font-mono text-zinc-100 placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                  />
                  <Tooltip label={uriVisible ? t('network.hideLink') : t('network.showLink')}><button
                    type="button"
                    onClick={() => setUriVisible((v) => !v)}
                    aria-label={uriVisible ? t('network.hideLink') : t('network.showLink')}
                    aria-pressed={uriVisible}
                   
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                  >
                    {uriVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button></Tooltip>
                </div>
              </div>

              <div
                className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  parsedSummary.valid
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  {parsedSummary.valid ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">
                    {parsedSummary.valid
                      ? parsedSummary.sni
                        ? t('network.nodeEndpointSni', { server: parsedSummary.server, port: parsedSummary.port, sni: parsedSummary.sni })
                        : t('network.nodeEndpointPlain', { server: parsedSummary.server, port: parsedSummary.port })
                      : parsedSummary.error}
                  </span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-zinc-400">
                  <label htmlFor="local-port-input">{t('network.portLabel')}</label>
                  <input
                    id="local-port-input"
                    type="number"
                    min={1024}
                    max={65535}
                    value={activeProfile.localPort}
                    onChange={(e) =>
                      updateActiveProfile({ localPort: Number(e.target.value) || 17890 })
                    }
                    className="glass-inset w-16 h-6 px-1.5 rounded text-white text-center font-mono"
                  />
                </div>
              </div>

              {realityWrongTransport && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-rose-500/10 border-rose-500/30 text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {t('network.realityTransportPre')}<code className="text-rose-100">type=tcp</code>{t('network.realityTransportMid')}<code className="text-rose-100">flow=xtls-rprx-vision</code>{t('network.realityTransportPost')}<code className="text-rose-100">type=</code>{t('network.realityTransportEnd')}
                  </span>
                </div>
              )}
              {showIpSniHint && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {t('network.ipSniPre')}<code className="text-amber-100">{effectiveSni}</code>{t('network.ipSniMid')}{' '}
                    <code className="text-amber-100">{t('network.ipSniDomainParam')}</code>{t('network.ipSniMid2')}<code className="text-amber-100">host=</code>{t('network.ipSniMid3')}<code className="text-amber-100">allowInsecure=1</code>{t('network.ipSniEnd')}
                  </span>
                </div>
              )}
              {parsedSummary.valid && parsedSummary.insecure && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {t('network.insecureUriBody')}
                  </span>
                </div>
              )}

              <div className="glass-inset flex items-center justify-between text-[11px] px-3 py-2 rounded-xl">
                <span className="flex items-center gap-2 text-zinc-300">
                  <Server className="w-3.5 h-3.5 text-zinc-400" />
                  {t('network.builtinModule')}
                  {connectionStatus?.singBoxAvailable ? (
                    <span className="text-emerald-400 font-medium">
                      {t('network.moduleReady')} {connectionStatus.singBoxVersion ? `(${connectionStatus.singBoxVersion})` : ''}
                    </span>
                  ) : (
                    <span className="text-amber-400 font-medium">{t('network.moduleNotFound')}</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowLogs((v) => !v)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  {t('network.logs')}
                  {showLogs ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              {showLogs && (
                <pre className="glass-inset p-3 rounded-xl text-[11px] font-mono text-zinc-400 max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {connectionStatus?.logs?.length
                    ? connectionStatus.logs.join('\n')
                    : t('network.noLogs')}
                </pre>
              )}
              {singBoxLogHint && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-100">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold">{t(singBoxLogHint.titleKey)}</p>
                    <ul className="mt-1.5 list-disc pl-4 space-y-1 text-amber-200/90">
                      {singBoxLogHint.stepKeys.map((stepKey, i) => <li key={i}>{t(stepKey)}</li>)}
                    </ul>
                  </div>
                </div>
              )}
              {showFpPicker && (
                <div className="glass-inset rounded-xl px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="utls-fp-select" className="text-[11px] font-medium text-zinc-300">
                      {t('network.utlsFingerprint')}
                    </label>
                    <span className="text-[11px] text-zinc-500">
                      {t('network.utlsCurrent', { fp: fpEffective ?? t('network.utlsNotSet') })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      id="utls-fp-select"
                      value={fpDraft}
                      onChange={(e) => setFpDraft(e.target.value)}
                      className="glass-inset h-9 flex-1 px-3 rounded-xl text-xs text-zinc-100 outline-none cursor-pointer"
                      style={{ colorScheme: 'dark' }}
                    >
                      <option value="">{t('network.utlsFromLink')}</option>
                      {UTLS_FINGERPRINTS.map((fp) => (
                        <option key={fp} value={fp}>{fp}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => persistProfilePatch({ utlsFingerprint: fpDraft || undefined })}
                      className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer shrink-0"
                    >
                      {t('network.utlsApplyCheck')}
                    </button>
                  </div>
                </div>
              )}
              {showRealityHandshakeHint && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t('network.realityHandshakeHint')}</span>
                </div>
              )}
              <div id="network-compat-card" className="glass-inset rounded-xl p-3 space-y-2 scroll-mt-24">
                <h4 className="text-xs font-semibold text-white">{t('network.compatTitle')}</h4>
                {([
                  { key: 'tlsFragment', titleKey: 'network.compatTlsFragment', subKey: 'network.compatTlsFragmentSub' },
                  { key: 'recordFragment', titleKey: 'network.compatRecordFragment', subKey: 'network.compatRecordFragmentSub' },
                  { key: 'disableMultiplex', titleKey: 'network.compatDisableMultiplex', subKey: 'network.compatDisableMultiplexSub' },
                  { key: 'disableTcpFastOpen', titleKey: 'network.compatDisableTcpFastOpen', subKey: 'network.compatDisableTcpFastOpenSub' },
                ] as const).map((row) => (
                  <label key={row.key} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-zinc-100">{t(row.titleKey)}</span>
                      <span className="block text-[11px] text-zinc-400 mt-0.5 leading-relaxed">{t(row.subKey)}</span>
                    </span>
                    <input
                      type="checkbox"
                      className="wc-checkbox shrink-0"
                      checked={Boolean(activeProfile[row.key])}
                      onChange={(e) => persistProfilePatch({ [row.key]: e.target.checked } as Partial<ProxyProfile>)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeProfile.mode === 'proxy' && (
            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-zinc-400">
                {t('network.proxyUrlLabel')}
              </label>
              <input
                type="text"
                value={activeProfile.proxyUrl}
                onChange={(e) => updateActiveProfile({ proxyUrl: e.target.value })}
                placeholder="socks5://127.0.0.1:10808"
                className="glass-inset w-full h-9 px-3 rounded-xl text-xs font-mono text-white wc-accent-focus outline-none"
              />
              <p className="text-[11px] text-[color:var(--text-muted)]">
                {t('network.proxyUrlHint')}
              </p>
            </div>
          )}

          {activeProfile.mode === 'direct' && (
            <p className="text-xs text-zinc-400">
              {t('network.directNote')}
            </p>
          )}
        </div>

        {conflictSources.length > 0 && activeProfile.mode !== 'direct' && (
          <div id="network-dpi-conflict-card" className="p-4 rounded-2xl bg-amber-500/[0.08] border border-amber-500/30 space-y-3 scroll-mt-24">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
              <div>
                <h3 className="text-xs font-semibold text-amber-100">{t('network.dpiConflictTitle')}</h3>
                <p className="text-[11px] text-amber-200/90 mt-1 leading-relaxed">{t('network.dpiConflictBody')}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => persistProfilePatch({ tlsFragment: true, recordFragment: true, disableMultiplex: true, disableTcpFastOpen: true })}
                className="h-8 px-3 rounded-xl bg-amber-500/80 hover:bg-amber-500 border border-amber-400/50 text-[11px] font-semibold text-black cursor-pointer"
              >
                {t('network.dpiConflictEnableCompat')}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyExclusionHost()}
                disabled={!exclusionHost}
                className="glass-inset h-8 px-3 rounded-xl hover:bg-[rgba(255,255,255,0.06)] text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {hostCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {hostCopied ? t('network.dpiConflictCopied') : t('network.dpiConflictCopyHost')}
              </button>
              {onOpenConnectionHelp && (
                <button
                  type="button"
                  onClick={onOpenConnectionHelp}
                  className="glass-inset h-8 px-3 rounded-xl hover:bg-[rgba(255,255,255,0.06)] text-[11px] font-medium text-zinc-200 cursor-pointer"
                >
                  {t('network.dpiConflictOpenHelp')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* 4-Step Diagnostics */}
        <div className="glass p-4 rounded-2xl space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-white">{t('network.diagTitle')}</h3>
              <p className="text-[11px] text-zinc-400">
                {t('network.diagSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDiagnose}
              disabled={diagnosing}
              className="h-8 px-3.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Activity className={`w-3.5 h-3.5 ${diagnosing ? 'animate-spin' : 'text-emerald-400'}`} />
              {diagnosing ? t('network.checking') : t('network.checkConnection')}
            </button>
          </div>

          {(diagResult || diagnosing) && (
            <div className="grid grid-cols-2 @[640px]:grid-cols-5 gap-2 pt-1">
              {[
                { label: t('network.diagProxyPort'), state: diagChipState(diagResult?.proxyReachable) },
                {
                  label: t('network.diagProxyDns'),
                  state: diagChipState(diagResult?.proxyDnsReachable),
                  extra: !diagnosing
                    ? diagResult?.proxyDnsResolver === 'system'
                      ? t('network.diagResolverSystem')
                      : diagResult?.proxyDnsResolver || diagResult?.proxyDnsHost || undefined
                    : undefined,
                },
                {
                  label: 'soundcloud.com',
                  state: diagChipState(diagResult?.webReachable),
                  extra: diagResult?.latencyMs ? t('network.latencyMs', { ms: diagResult.latencyMs }) : undefined,
                },
                { label: 'api-v2 + client_id', state: diagChipState(diagResult?.apiReachable) },
                { label: t('network.diagCdn'), state: diagChipState(diagResult?.cdnReachable) },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                    step.state === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      : step.state === 'fail'
                        ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                        : 'bg-white/5 border-white/10 text-zinc-400'
                  }`}
                >
                  {step.state === 'ok' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : step.state === 'fail' ? (
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                  )}
                  <div className="min-w-0">
                    <Tooltip label={step.label} className="w-full min-w-0"><div className="truncate font-medium">{step.label}</div></Tooltip>
                    {step.extra && <div className="text-[10px] opacity-80">{step.extra}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {connectionStatus?.state === 'connecting' && connectionStatus.phase && (
            <div role="status" className="flex items-center gap-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
              <span className="tabular-nums">{connectionStatus.phase}</span>
            </div>
          )}
          {connectionStatus?.state === 'connected' && (connectionStatus.attempt ?? 1) > 1 && (
            <div role="status" className="flex items-center gap-2 text-[11px] text-emerald-200 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('network.connectedAfterRetry')}</span>
            </div>
          )}
          {(connectionStatus?.lastError || diagResult?.error) && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {diagResult?.error || connectionStatus?.lastError}
            </div>
          )}
        </div>

        {/* Явное сохранение для текстовых правок (ссылка, порт, имя) */}
        <div className="flex items-center justify-end gap-2">
          <span className="text-[10px] text-[color:var(--text-muted)] mr-auto">{t('network.immediateHint')}</span>
          <button
            type="button"
            onClick={() => persist(draft)}
            className="h-9 px-4 rounded-xl text-xs font-semibold text-zinc-100 border border-white/[0.09] bg-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] transition cursor-pointer"
          >
            {t('network.saveAndApply')}
          </button>
        </div>

        {/* Network automation preferences */}
        <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-3">
          <label className="glass-inset flex items-center justify-between p-3 rounded-xl cursor-pointer">
            <span className="text-xs text-zinc-200">{t('network.autoStartProxy')}</span>
            <input
              type="checkbox"
              checked={draft.autoConnectProxy}
              onChange={(e) => persist({ ...draft, autoConnectProxy: e.target.checked })}
              className="wc-checkbox"
            />
          </label>

          <Tooltip label={t('network.geoBypassTitle')}><label
           
            className="glass-inset flex items-center justify-between p-3 rounded-xl cursor-pointer"
          >
            <span className="text-xs text-zinc-200">{t('network.geoBypassLabel')}</span>
            <input
              type="checkbox"
              checked={draft.autoBypassGeoBlocked ?? true}
              onChange={(e) => persist({ ...draft, autoBypassGeoBlocked: e.target.checked })}
              className="wc-checkbox"
            />
          </label></Tooltip>
        </div>
      </div>
      </div>
    </div>
  );
};
