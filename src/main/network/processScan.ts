import { execFile } from 'node:child_process';

/**
 * Локальное чтение списка процессов Windows и состояния службы WinDivert —
 * только для детекта возможного конфликта с DPI-обходчиком (см. shared/dpiConflict).
 * Сети нет: tasklist и sc query выполняются на этой же машине.
 * Имена процессов никуда не отправляются и в отчёт поддержки не попадают.
 */

function execText(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { encoding: 'utf8', timeout: 4000, windowsHide: true }, (error, stdout) => {
      resolve(error ? '' : String(stdout ?? ''));
    });
  });
}

/** tasklist /FO CSV /NH: первая колонка каждой строки — образ процесса в кавычках. */
export function parseTaskListCsv(output: string): string[] {
  const names: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^"([^"]+)"/);
    if (match) names.push(match[1]);
  }
  return names;
}

/** Вывод sc query: служба запущена, если STATE помечен RUNNING. */
export function isWinDivertServiceRunning(output: string): boolean {
  return /STATE\s*:\s*\d+\s+RUNNING/i.test(output);
}

/** Имена запущенных процессов Windows; вне Windows — пустой список. */
export async function listWindowsProcessNames(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  const output = await execText('tasklist', ['/FO', 'CSV', '/NH']);
  return parseTaskListCsv(output);
}

/** Имена служб, которые выглядят как WinDivert и запущены; вне Windows — пусто. */
export async function listWinDivertServices(): Promise<string[]> {
  if (process.platform !== 'win32') return [];
  const output = await execText('sc', ['query', 'WinDivert']);
  return isWinDivertServiceRunning(output) ? ['WinDivert'] : [];
}
