import fs from 'node:fs';
import path from 'node:path';
import { app, clipboard } from 'electron';
import { buildSupportReport, sanitizeLogText } from '../shared/sanitizeLog';
import type { ConnectionStatus } from '../shared/types';

interface SupportReportOptions {
  getConnectionStatus: () => ConnectionStatus | null;
  logFileName?: string;
}

/** Сводка сети для отчёта поддержки: только факт конфликта и коды причин, без имён процессов и адресов. */
export function networkSummary(status: ConnectionStatus | null): { mode: string; summary: string } {
  if (!status) return { mode: 'неизвестно', summary: 'статус недоступен' };
  const diag = status.diagnostics;
  const mark = (ok: boolean | undefined) => (ok ? 'ок' : 'нет');
  const conflictPart = status.dpiConflict?.sources?.length ? 'конфликт с обходчиком: да' : '';
  if (!diag) {
    return { mode: status.activeMode, summary: [`состояние: ${status.state}`, conflictPart, status.lastError ? `ошибка: ${status.lastError}` : ''].filter(Boolean).join('; ') };
  }
  return {
    mode: status.activeMode,
    summary: [
      `состояние: ${status.state}`,
      `порт: ${mark(diag.proxyReachable)}`,
      `сайт: ${mark(diag.webReachable)}`,
      `api: ${mark(diag.apiReachable)}`,
      `cdn: ${mark(diag.cdnReachable)}`,
      diag.latencyMs ? `задержка: ${diag.latencyMs}мс` : '',
      diag.failureReason ? `причина: ${diag.failureReason}` : '',
      conflictPart,
      diag.error ? `ошибка: ${diag.error}` : '',
    ]
      .filter(Boolean)
      .join('; '),
  };
}

/** Собирает диагностический отчёт и кладёт его в буфер обмена. Ничего не отправляет в сеть. */
export function copySupportReportToClipboard(options: SupportReportOptions, failureCategory?: string): { ok: true; chars: number } | { ok: false; error: string } {
  try {
    const logFileName = options.logFileName ?? 'startup.log';
    let logTail = '';
    try {
      logTail = fs.readFileSync(path.join(app.getPath('userData'), logFileName), 'utf8');
    } catch {
      logTail = '(startup.log недоступен)';
    }
    const status = options.getConnectionStatus();
    const { mode, summary } = networkSummary(status);
    const report = buildSupportReport(
      {
        appVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        networkMode: mode,
        networkSummary: sanitizeLogText(summary),
        // Категория — закрытый перечень из shared/health.ts; отрезаем длину на всякий случай.
        failureCategory: typeof failureCategory === 'string' && /^[a-z][a-z-]{0,31}$/.test(failureCategory) ? failureCategory : undefined,
      },
      logTail
    );
    clipboard.writeText(report);
    return { ok: true, chars: report.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
