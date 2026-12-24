import { useId, useState } from 'react';
import { ChevronDown, ExternalLink, Map, Milestone } from 'lucide-react';
import roadmap from '../../ROADMAP.md?raw';

// Each "## version · title" has a one-line summary followed by "###" bullet groups.
// Keep the document as plain text in the shell, including when offline.
const releases = roadmap
  .replace(/\r\n/g, '\n')
  .split(/^## /m)
  .flatMap((section) => {
    const [intro, ...groups] = section.split(/^### /m);
    const [heading, summary] = intro.trim().split(/\n+/);
    const match = /^(\d+\.\d+) · (.+)$/.exec(heading);
    if (!match) return [];
    return [
      {
        version: match[1],
        name: match[2],
        summary,
        groups: groups.map((group) => ({
          title: group.split('\n')[0],
          items: group
            .split('\n')
            .filter((line) => line.startsWith('- '))
            .map((line) => line.slice(2)),
        })),
      },
    ];
  });

export default function LumaRoadmapPanel({ isDark, surfaceCls }: { isDark: boolean; surfaceCls: string }) {
  const [selected, select] = useState(0);
  const id = useId();
  const release = releases[selected];
  const accent = isDark ? 'text-sky-300' : 'text-sky-800';
  const line = isDark ? 'border-white/10' : 'border-slate-200';
  const hover = isDark ? 'hover:bg-white/10' : 'hover:bg-sky-50';

  return (
    <section aria-label="Дорожная карта Luma OS" className={`min-w-0 rounded-2xl border p-4 space-y-3 ${surfaceCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Map size={17} className={accent} aria-hidden /> Дорожная карта
        </h3>
        <a
          href="https://github.com/Tveexty/L_H-3.0/blob/main/ROADMAP.md"
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${accent}`}
        >
          План на GitHub <ExternalLink size={13} aria-hidden />
        </a>
      </div>
      {release ? (
        <>
          <div role="tablist" aria-label="Планы по версиям" className="flex flex-wrap gap-1.5">
            {releases.map(({ version, name }, index) => (
              <button
                key={version}
                type="button"
                role="tab"
                id={`${id}-tab-${index}`}
                aria-controls={`${id}-plan`}
                aria-selected={index === selected}
                tabIndex={index === selected ? 0 : -1}
                title={name}
                onClick={() => select(index)}
                onKeyDown={(e) => {
                  let next = index;
                  switch (e.key) {
                    case 'Home':
                      next = 0;
                      break;
                    case 'End':
                      next = releases.length - 1;
                      break;
                    case 'ArrowRight':
                      next = (index + 1) % releases.length;
                      break;
                    case 'ArrowLeft':
                      next = (index + releases.length - 1) % releases.length;
                      break;
                    default:
                      return;
                  }
                  e.preventDefault();
                  select(next);
                  document.getElementById(`${id}-tab-${next}`)?.focus();
                }}
                className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-sky-500 ${
                  index === selected ? 'border-sky-700 bg-sky-700 text-white' : line + ' ' + hover
                }`}
              >
                {version}
              </button>
            ))}
          </div>
          <div key={release.version} role="tabpanel" id={`${id}-plan`} aria-labelledby={`${id}-tab-${selected}`}>
            <div
              className={`rounded-xl p-3 ${isDark ? 'bg-gradient-to-r from-sky-500/15 to-indigo-500/10' : 'bg-gradient-to-r from-sky-50 to-indigo-50'}`}
            >
              <div className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide ${accent}`}>
                <Milestone size={14} aria-hidden /> В планах на {release.version}
              </div>
              <h4 className="mt-1 text-lg font-bold">{release.name}</h4>
              <p className="mt-1 text-xs leading-relaxed">{release.summary}</p>
            </div>
            {release.groups.map(({ title, items }) => (
              <details key={title} className={`group border-b last:border-none ${line}`}>
                <summary
                  className={`flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 py-2.5 text-xs font-semibold ${hover}`}
                >
                  {title}
                  <ChevronDown size={15} aria-hidden className="shrink-0 group-open:rotate-180" />
                </summary>
                <ul className="space-y-2 pl-6 pr-2 pb-3 list-disc text-xs leading-relaxed marker:text-sky-500">
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      ) : (
        <p className="text-xs">Откройте план на GitHub, чтобы посмотреть версии.</p>
      )}
    </section>
  );
}
