import type { LogLine } from '../api/types';

export interface LogError {
  /** Номер строки в логе — чтобы прокрутить к ней */
  index: number;
  /** Текст без служебного префикса «Error (209053):» */
  message: string;
  code?: string;
}

/** Первая строка ошибки quartus_pgm в логе — её показываем в баннере вместо общего «Ошибка прошивки» */
export function firstError(lines: LogLine[]): LogError | null {
  const index = lines.findIndex((l) => l.tone === 'error');
  if (index < 0) return null;
  const text = lines[index].text.trim();
  const m = /^Error(?:\s*\((\d+)\))?:\s*(.*)$/i.exec(text);
  return m ? { index, code: m[1], message: m[2] || text } : { index, message: text };
}
