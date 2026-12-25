/**
 * Which of a week's main meetings the front page lists: one a council, and most fall on two or three days, so each
 * day's fullest agenda, then each day's next, until the list is full. In a quiet week what is left goes to meetings
 * with no business to show, because the agenda isn't out or holds nothing on a subject, then to a council's others.
 */

export interface Due {
  councilId: string;
  date: string;
  startTime: string | null;
  items: string[];
  /** How many items on a subject its agenda holds. */
  n: number;
}

function acrossDays<T extends Due>(meetings: T[]): T[] {
  const days = new Map<string, T[]>();
  for (const m of meetings) days.set(m.date, [...(days.get(m.date) ?? []), m]);
  const byDay = [...days.keys()].sort().map((d) => days.get(d)!.sort((a, b) => b.n - a.n || a.councilId.localeCompare(b.councilId)));
  const most = Math.max(0, ...byDay.map((d) => d.length));
  return Array.from({ length: most }, (_, i) => byDay.flatMap((d) => (d[i] ? [d[i]] : []))).flat();
}

const inTime = (a: Due, b: Due) => a.date.localeCompare(b.date) || (a.startTime ?? "99").localeCompare(b.startTime ?? "99") || a.councilId.localeCompare(b.councilId);
const bare = (m: Due) => Number(!m.items.length);

export function pickForWeek<T extends Due>(meetings: T[], limit: number): T[] {
  const councils = new Set<string>();
  const turns: T[][] = [[], [], [], []];
  for (const m of [...meetings].sort((a, b) => bare(a) - bare(b) || inTime(a, b))) {
    turns[(councils.has(m.councilId) ? 2 : 0) + bare(m)].push(m);
    councils.add(m.councilId);
  }
  return turns.flatMap(acrossDays).slice(0, limit).sort(inTime);
}
