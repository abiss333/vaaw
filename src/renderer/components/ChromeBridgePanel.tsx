import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../../i18n/intl';
import type { ChromeBridgeStatus } from '../../shared/chromeBridge';
import { getBridge } from '../services/bridge';
import { t } from '../../i18n';

export function ChromeBridgePanel() {
  const bridge = useMemo(() => getBridge(), []);
  const [status, setStatus] = useState<ChromeBridgeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reload = useCallback(() => { void bridge.getChromeBridgeStatus().then(setStatus).catch(() => undefined); }, [bridge]);
  useEffect(() => { reload(); const timer = setInterval(reload, 3000); return () => clearInterval(timer); }, [reload]);
  const run = async (action: () => Promise<ChromeBridgeStatus>) => {
    setBusy(true); setError('');
    try { setStatus(await action()); } catch (err) { setError(err instanceof Error ? err.message : t('main.cbHelperError')); }
    finally { setBusy(false); }
  };
  const button = 'rounded-lg px-3 py-2 text-xs border border-white/15 bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] disabled:opacity-40';
  return <section className="rounded-xl border border-orange-400/20 bg-orange-400/[0.03] p-4 space-y-3">
    <div className="flex justify-between gap-3"><h3 className="text-sm font-semibold">{t('main.cbSessionTitle')}</h3><span className="text-[10px] text-orange-200">{t('main.cbLocalNote')}</span></div>
    <p className="text-xs text-zinc-400 leading-relaxed">{t('main.cbIntro')}</p>
    <p className="text-xs text-zinc-300" role="status">{status?.message || t('main.cbChecking')}</p>
    <div className="flex gap-2 flex-wrap">
      <button className={button} disabled={busy || !bridge.isElectron} onClick={() => void run(() => bridge.installChromeBridge())}>{busy ? t('main.cbWait') : status?.installed ? t('main.cbReinstall') : t('main.cbInstall')}</button>
      {status?.installed && <button className={button} disabled={busy} onClick={() => void run(() => bridge.beginChromePairing())}>{t('main.cbNewCode')}</button>}
      {status?.installed && <button className={button} onClick={() => void bridge.openChromeExtensionFolder().catch(err => setError(String(err)))}>{t('main.cbExtFolder')}</button>}
      {status?.paired && <button className={button} disabled={busy} onClick={() => void run(() => bridge.disconnectChromeBridge())}>{t('main.cbDisconnect')}</button>}
    </div>
    {status?.installed && <ol className="list-decimal pl-4 text-[11px] text-zinc-400 space-y-1 leading-relaxed">
      <li>{t('main.cbStep1Before')}<code className="text-zinc-200 select-all">chrome://extensions</code>{t('main.cbStep1After')}</li>
      <li>{t('main.cbStep2')}</li>
      <li>{t('main.cbStep3')}</li>
    </ol>}
    {status?.pairingCode && <div className="rounded-lg bg-black/30 p-3"><div className="text-[10px] text-zinc-400">{t('main.cbPairingLabel')}</div><div className="font-mono text-2xl tracking-[0.3em] select-all text-orange-200">{status.pairingCode}</div></div>}
    {status?.pendingAccount && <div className="rounded-lg border border-amber-500/30 p-3 text-xs space-y-2"><p>{t('main.cbDifferentAccountBefore')}<b>{status.pendingAccount.username}</b>{t('main.cbDifferentAccountAfter', { id: status.pendingAccount.id })}</p><button className={button} disabled={busy} onClick={() => void run(() => bridge.confirmChromeAccount())}>{t('main.cbConfirmAccount')}</button></div>}
    {status?.lastSync && <p className="text-[10px] text-[color:var(--text-muted)]">{t('main.cbLastSync', { when: formatDateTime(new Date(status.lastSync)) })}</p>}
    <p className="text-[10px] text-[color:var(--text-muted)] leading-relaxed">{t('main.cbFooterNote')}</p>
    {error && <p role="alert" className="text-xs text-rose-300 break-words">{error}</p>}
  </section>;
}
