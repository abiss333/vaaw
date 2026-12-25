/**
 * Общий логгер startup.log (userData). Файл не содержит пользовательских данных —
 * только технические сообщения запуска и сети. Запись никогда не должна бросать.
 */
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export function logStartup(message: string, error?: unknown): void {
  try {
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'startup.log'),
      `${new Date().toISOString()} ${message}${error ? ': ' + (error instanceof Error ? error.stack || error.message : String(error)) : ''}\n`
    );
  } catch { /* Logging must not prevent startup. */ }
}
