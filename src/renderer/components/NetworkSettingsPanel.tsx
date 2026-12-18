import { removeProxyProfile } from '../../shared/proxyProfiles';
import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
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
import { inspectProxyProfileInput } from '../../shared/proxyParser';
import type {
  AppSettings,
  ConnectionStatus,
  ImportProxyUrlResult,
  NetworkDiagnostics,
  ProxyMode,
  ProxyProfile,
} from '../../shared/types';

interface NetworkSettingsPanelProps {
  draft: AppSettings;
  setDraft: React.Dispatch<React.SetStateAction<AppSettings>>;
  connectionStatus: ConnectionStatus | null;
  onSaveAndApply: (next: AppSettings) => Promise<void>;
  onRunDiagnostics: () => Promise<NetworkDiagnostics>;
  onImportFromUrl: (urlOrText: string) => Promise<ImportProxyUrlResult>;
}

const MODE_OPTIONS: Array<{ id: ProxyMode; label: string }> = [
  { id: 'singbox-uri', label: 'Ссылка провайдера' },
  { id: 'proxy', label: 'SOCKS5 / HTTP' },
  { id: 'direct', label: 'Напрямую' },
];

export const NetworkSettingsPanel: React.FC<NetworkSettingsPanelProps> = ({
  draft,
  setDraft,
  connectionStatus,
  onSaveAndApply,
  onRunDiagnostics,
  onImportFromUrl,
}) => {
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagResult, setDiagResult] = useState<NetworkDiagnostics | null>(
    connectionStatus?.diagnostics || null
  );
  const [showLogs, setShowLogs] = useState(false);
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
      return {
        title: 'Reality: сервер не подтверждает клиента (reality verification failed)',
        steps: [
          'Сравните с личным кабинетом провайдера: pbk (public key), sid (short id, если он задан — обязан быть в ссылке) и sni (домен-маскировка, IP не подходит).',
          'Reality работает только поверх type=tcp (с flow=xtls-rprx-vision); пара Reality + type=ws не подключается в принципе.',
          'Проверьте системное время Windows: REALITY чувствителен к рассинхрону (Параметры → Время и язык → Синхронизировать сейчас).',
          'Если провайдер сменил ключ или узел — возьмите свежую ссылку целиком и замените старую.',
          'Значения pbk/sid/sni/fp можно посмотреть глазиком в поле «Ссылка» — сверьтесь с личным кабинетом, не вводя их наугад.',
        ],
      };
    }
    if (text.includes('ip sans') || text.includes('x509') || text.includes('certificate')) {
      return {
        title: 'Проверка сертификата не прошла',
        steps: [
          'Проверьте, что в ссылке задан sni=<домен> (из личного кабинета провайдера), а не IP-адрес.',
          'Если sni задан и совпадает с кабинетом — проверьте системное время Windows.',
          'Критический крайний случай: allowInsecure=1 (проверка сертификата отключится).',
        ],
      };
    }
    if (text.includes('record header too large') || text.includes('handshake failure')) {
      return {
        title: 'Сервер не принял рукопожатие',
        steps: [
          'Обычно это означает, что тип транспорта/порт ссылки не соответствует настройке сервера (например, WS вместо TCP/TLS).',
          'Сверьте type=, path=, host= и порт с личным кабинетом провайдера или запросите свежую ссылку.',
        ],
      };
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

  const addProfile = () => {
    const id = `profile-${Date.now()}`;
    const nextProfile: ProxyProfile = {
      id,
      name: `Сервер #${draft.profiles.length + 1}`,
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
      text: `Импортировано подключений: ${res.importedCount}${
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
      if (!res.profiles?.length) throw new Error('Подписка не содержит профилей');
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
    return 'Узел';
  };

  return (
    <div className="flex flex-col md:flex-row gap-5 min-h-0">
      {/* Left sidebar: Connections */}
      <aside className="w-full md:w-72 shrink-0 rounded-2xl border border-white/[0.07] bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] p-4 flex flex-col gap-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Подключения ({draft.profiles.length})
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 max-h-56 md:max-h-[340px] pr-1">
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
                    : 'bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)] border-transparent hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] text-zinc-300'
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
                    {prof.subscriptionUrl && <span>· Подписка</span>}
                  </div>
                </div>

                {draft.profiles.length > 1 && (
                  <button aria-label="Удалить профиль"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteProfile(prof.id);
                    }}
                    className="p-1 rounded text-[color:var(--text-muted)] hover:text-rose-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                    title="Удалить профиль"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
            Импорт из ссылки / URL
          </button>

          <button
            type="button"
            onClick={addProfile}
            className="w-full h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Пустой профиль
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
                  Добавить по URL или из ссылки подписки
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Ссылки подписки (<code className="text-zinc-300">https://...</code>) и прямые ссылки узлов от вашего провайдера: VLESS, VMess, Trojan, Shadowsocks, Hysteria2 (<code className="text-zinc-300">hysteria2://</code>/<code className="text-zinc-300">hy2://</code>)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Закрыть импорт"
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              rows={2}
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder="https://sub.example.com/xxxx  или  ссылка узла"
              className="w-full p-2.5 rounded-xl bg-black/50 border border-white/10 text-xs font-mono text-white placeholder:text-[color:var(--text-muted)] focus:border-emerald-500/60 outline-none resize-none"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handlePasteClipboard()}
                className="h-8 px-3 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-[11px] font-medium text-zinc-300 flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Вставить из буфера
              </button>

              <button
                type="button"
                disabled={importing || !importInput.trim()}
                onClick={() => void handleImportSubmit()}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
              >
                {importing ? 'Загрузка…' : 'Добавить по URL'}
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
                  Ссылка отключает проверку сертификата
                </h3>
                <p className="text-[11px] text-amber-200/90 mt-1 leading-relaxed">
                  В одном или нескольких узлах из этой ссылки включён параметр{' '}
                  <code className="text-amber-100">allowInsecure</code> (или{' '}
                  <code className="text-amber-100">insecure=1</code>): приложение перестанет
                  проверять подлинность сервера, и трафик смогут перехватить. Используйте это,
                  только если провайдер явно рекомендует и вы ему доверяете.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingInsecureImport(null)}
                className="h-8 px-3 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                Не использовать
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
                Всё равно использовать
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
        <div className="p-4 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.07] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-zinc-400 mb-1" htmlFor="connection-name-input">
                Название подключения
              </label>
              <input
                id="connection-name-input"
                type="text"
                value={activeProfile.name}
                onChange={(e) => updateActiveProfile({ name: e.target.value })}
                className="w-full h-9 px-3 rounded-xl bg-black/40 border border-white/10 text-xs text-white wc-accent-focus outline-none"
              />
            </div>

            {activeProfile.subscriptionUrl && (
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportSubmit(activeProfile.subscriptionUrl)}
                className="h-9 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
                Обновить подписку
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Тип маршрутизации
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/45 border border-white/[0.08]">
              {MODE_OPTIONS.map((opt) => {
                const active = activeProfile.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      persist({
                        ...draft,
                        profiles: draft.profiles.map((p) => (p.id === activeProfile.id ? { ...p, mode: opt.id } : p)),
                      })
                    }
                    className={`h-8 rounded-lg text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'wc-accent-bg text-[color:var(--wc-on-accent,#ffffff)] shadow'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeProfile.mode === 'singbox-uri' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1" htmlFor="vless-uri-input">
                  Ссылка от вашего провайдера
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
                    placeholder="Вставьте ссылку из письма или личного кабинета провайдера…"
                    className="w-full h-11 pl-3 pr-11 rounded-xl bg-black/45 border border-white/10 text-xs font-mono text-zinc-100 placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setUriVisible((v) => !v)}
                    aria-label={uriVisible ? 'Скрыть ссылку' : 'Показать ссылку'}
                    aria-pressed={uriVisible}
                    title={uriVisible ? 'Скрыть ссылку' : 'Показать ссылку'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] flex items-center justify-center transition cursor-pointer"
                  >
                    {uriVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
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
                      ? `Узел ${parsedSummary.server}:${parsedSummary.port}${parsedSummary.sni ? ` · SNI: ${parsedSummary.sni}` : ''}`
                      : parsedSummary.error}
                  </span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-zinc-400">
                  <label htmlFor="local-port-input">Порт:</label>
                  <input
                    id="local-port-input"
                    type="number"
                    min={1024}
                    max={65535}
                    value={activeProfile.localPort}
                    onChange={(e) =>
                      updateActiveProfile({ localPort: Number(e.target.value) || 17890 })
                    }
                    className="w-16 h-6 px-1.5 rounded bg-black/40 border border-white/10 text-white text-center font-mono"
                  />
                </div>
              </div>

              {realityWrongTransport && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-rose-500/10 border-rose-500/30 text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Reality требует <code className="text-rose-100">type=tcp</code> (с <code className="text-rose-100">flow=xtls-rprx-vision</code>).
                    В ссылке указан другой транспорт — подключение не установится ни при каких ключах.
                    Возьмите у провайдера корректную ссылку или исправьте <code className="text-rose-100">type=</code>.
                  </span>
                </div>
              )}
              {showIpSniHint && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Ссылка не задаёт SNI — сертификат проверяется на адрес <code className="text-amber-100">{effectiveSni}</code>,
                    а у большинства серверов нет IP SAN. Добавьте в ссылку параметр{' '}
                    <code className="text-amber-100">sni=&lt;домен&gt;</code> (например, из личного кабинета провайдера)
                    или укажите параметр <code className="text-amber-100">host=</code> (его же приложение использует как SNI для TLS).
                    Крайний случай — <code className="text-amber-100">allowInsecure=1</code>: проверка сертификата отключится.
                  </span>
                </div>
              )}
              {parsedSummary.valid && parsedSummary.insecure && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Ссылка отключает проверку сертификата сервера. Это снижает защиту соединения:
                    трафик можно перехватить. Используйте только если провайдер явно советует так
                    делать и вы ему доверяете.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] px-3 py-2 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.06]">
                <span className="flex items-center gap-2 text-zinc-300">
                  <Server className="w-3.5 h-3.5 text-zinc-400" />
                  Встроенный модуль подключения:
                  {connectionStatus?.singBoxAvailable ? (
                    <span className="text-emerald-400 font-medium">
                      готово {connectionStatus.singBoxVersion ? `(${connectionStatus.singBoxVersion})` : ''}
                    </span>
                  ) : (
                    <span className="text-amber-400 font-medium">не найдено</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowLogs((v) => !v)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  Логи
                  {showLogs ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              {showLogs && (
                <pre className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] font-mono text-zinc-400 max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {connectionStatus?.logs?.length
                    ? connectionStatus.logs.join('\n')
                    : 'Логов пока нет.'}
                </pre>
              )}
              {singBoxLogHint && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-[11px] bg-amber-500/10 border-amber-500/30 text-amber-100">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold">{singBoxLogHint.title}</p>
                    <ul className="mt-1.5 list-disc pl-4 space-y-1 text-amber-200/90">
                      {singBoxLogHint.steps.map((step, i) => <li key={i}>{step}</li>)}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeProfile.mode === 'proxy' && (
            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-zinc-400">
                URL прокси (`socks5://...` или `http://...`)
              </label>
              <input
                type="text"
                value={activeProfile.proxyUrl}
                onChange={(e) => updateActiveProfile({ proxyUrl: e.target.value })}
                placeholder="socks5://127.0.0.1:10808"
                className="w-full h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs font-mono text-white wc-accent-focus outline-none"
              />
              <p className="text-[11px] text-[color:var(--text-muted)]">
                Совместимо с Nekoray (2080), v2rayN (10808), Hiddify (12334) и личными SOCKS5/HTTP прокси.
              </p>
            </div>
          )}

          {activeProfile.mode === 'direct' && (
            <p className="text-xs text-zinc-400">
              Прямое соединение без встроенного прокси. Используйте, если у вас включён системный VPN.
            </p>
          )}
        </div>

        {/* 4-Step Diagnostics */}
        <div className="p-4 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-white">Диагностика доступа к SoundCloud</h3>
              <p className="text-[11px] text-zinc-400">
                Проверяет локальный порт, сайт, API v2 и аудио/обложки CDN
              </p>
            </div>
            <button
              type="button"
              onClick={handleDiagnose}
              disabled={diagnosing}
              className="h-8 px-3.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Activity className={`w-3.5 h-3.5 ${diagnosing ? 'animate-spin' : 'text-emerald-400'}`} />
              {diagnosing ? 'Проверка…' : 'Проверить связь'}
            </button>
          </div>

          {diagResult && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {[
                { label: 'Порт прокси', ok: diagResult.proxyReachable },
                {
                  label: 'soundcloud.com',
                  ok: diagResult.webReachable,
                  extra: diagResult.latencyMs ? `${diagResult.latencyMs}мс` : undefined,
                },
                { label: 'api-v2 + client_id', ok: diagResult.apiReachable },
                { label: 'CDN аудио/обложки', ok: diagResult.cdnReachable },
              ].map((step) => (
                <div
                  key={step.label}
                  className={`px-3 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                    step.ok
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                  }`}
                >
                  {step.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{step.label}</div>
                    {step.extra && <div className="text-[10px] opacity-80">{step.extra}</div>}
                  </div>
                </div>
              ))}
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
          <span className="text-[10px] text-[color:var(--text-muted)] mr-auto">Чекбоксы и выбор подключения применяются сразу; правки полей — по кнопке</span>
          <button
            type="button"
            onClick={() => persist(draft)}
            className="h-9 px-4 rounded-xl text-xs font-semibold text-zinc-100 border border-white/[0.09] bg-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] transition cursor-pointer"
          >
            Сохранить и применить
          </button>
        </div>

        {/* Network automation preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between p-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.06] cursor-pointer">
            <span className="text-xs text-zinc-200">Автозапуск прокси при старте</span>
            <input
              type="checkbox"
              checked={draft.autoConnectProxy}
              onChange={(e) => persist({ ...draft, autoConnectProxy: e.target.checked })}
              className="w-4 h-4"
              style={{ accentColor: 'var(--wc-accent)' }}
            />
          </label>

          <label
            title="Автоматически обходит BLOCK/SNIP треки в РФ и РБ через резервный прокси-туннель, виджет SoundCloud и поиск доступных версий"
            className="flex items-center justify-between p-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.06] cursor-pointer"
          >
            <span className="text-xs text-zinc-200">Автообход BLOCK/SNIP в РФ и РБ</span>
            <input
              type="checkbox"
              checked={draft.autoBypassGeoBlocked ?? true}
              onChange={(e) => persist({ ...draft, autoBypassGeoBlocked: e.target.checked })}
              className="w-4 h-4"
              style={{ accentColor: 'var(--wc-accent)' }}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
