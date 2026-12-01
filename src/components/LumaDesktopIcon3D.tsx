import React from 'react';
import {
  Activity,
  AppWindow,
  Calculator,
  Calendar,
  Camera,
  Code2,
  Cpu,
  File,
  FileCode,
  FileImage,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  Link2,
  MonitorSmartphone,
  Settings,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';

export interface DesktopIcon3DProps {
  kind: string;
  target: string;
  iconName: string;
  label: string;
  sizePx: number;
  isDark: boolean;
  shapeClass?: string;
}

interface Palette3D {
  gradFrom: string;
  gradVia: string;
  gradTo: string;
  glow: string;
  accent: string;
}

function resolvePalette3D(kind: string, target: string, iconName: string): Palette3D {
  const key = `${kind}:${target}:${iconName}`.toLowerCase();
  if (key.includes('explorer') || key.includes('folderopen') || key.includes('disk_folder')) {
    return {
      gradFrom: 'rgba(56, 189, 248, 0.88)',
      gradVia: 'rgba(37, 99, 235, 0.78)',
      gradTo: 'rgba(30, 58, 138, 0.92)',
      glow: 'rgba(56, 189, 248, 0.55)',
      accent: '#bae6fd',
    };
  }
  if (key.includes('apps') || key.includes('appwindow')) {
    return {
      gradFrom: 'rgba(129, 140, 248, 0.90)',
      gradVia: 'rgba(99, 102, 241, 0.80)',
      gradTo: 'rgba(67, 56, 202, 0.92)',
      glow: 'rgba(129, 140, 248, 0.55)',
      accent: '#e0e7ff',
    };
  }
  if (key.includes('terminal') || key.includes('cmd')) {
    return {
      gradFrom: 'rgba(30, 41, 59, 0.92)',
      gradVia: 'rgba(15, 23, 42, 0.88)',
      gradTo: 'rgba(2, 6, 23, 0.96)',
      glow: 'rgba(52, 211, 153, 0.45)',
      accent: '#34d399',
    };
  }
  if (key.includes('taskmgr') || key.includes('cpu') || key.includes('tracker')) {
    return {
      gradFrom: 'rgba(16, 185, 129, 0.88)',
      gradVia: 'rgba(5, 150, 105, 0.80)',
      gradTo: 'rgba(6, 78, 59, 0.92)',
      glow: 'rgba(16, 185, 129, 0.52)',
      accent: '#a7f3d0',
    };
  }
  if (key.includes('settings')) {
    return {
      gradFrom: 'rgba(148, 163, 184, 0.85)',
      gradVia: 'rgba(71, 85, 105, 0.82)',
      gradTo: 'rgba(30, 41, 59, 0.95)',
      glow: 'rgba(148, 163, 184, 0.45)',
      accent: '#f1f5f9',
    };
  }
  if (key.includes('ai') || key.includes('sparkles')) {
    return {
      gradFrom: 'rgba(56, 189, 248, 0.92)',
      gradVia: 'rgba(168, 85, 247, 0.86)',
      gradTo: 'rgba(236, 72, 153, 0.88)',
      glow: 'rgba(192, 132, 252, 0.60)',
      accent: '#ffffff',
    };
  }
  if (key.includes('trash')) {
    return {
      gradFrom: 'rgba(244, 63, 94, 0.85)',
      gradVia: 'rgba(190, 18, 60, 0.82)',
      gradTo: 'rgba(136, 19, 55, 0.94)',
      glow: 'rgba(244, 63, 94, 0.48)',
      accent: '#fecdd3',
    };
  }
  if (key.includes('note') || key.includes('sticky')) {
    return {
      gradFrom: 'rgba(251, 191, 36, 0.92)',
      gradVia: 'rgba(245, 158, 11, 0.84)',
      gradTo: 'rgba(180, 83, 9, 0.92)',
      glow: 'rgba(251, 191, 36, 0.52)',
      accent: '#fef3c7',
    };
  }
  if (key.includes('superdevice') || key.includes('connect')) {
    return {
      gradFrom: 'rgba(6, 182, 212, 0.90)',
      gradVia: 'rgba(37, 99, 235, 0.84)',
      gradTo: 'rgba(30, 64, 175, 0.94)',
      glow: 'rgba(6, 182, 212, 0.55)',
      accent: '#cffafe',
    };
  }
  if (key.includes('security') || key.includes('shield')) {
    return {
      gradFrom: 'rgba(34, 197, 94, 0.88)',
      gradVia: 'rgba(21, 128, 61, 0.82)',
      gradTo: 'rgba(20, 83, 45, 0.94)',
      glow: 'rgba(34, 197, 94, 0.50)',
      accent: '#dcfce7',
    };
  }
  if (key.includes('code')) {
    return {
      gradFrom: 'rgba(59, 130, 246, 0.90)',
      gradVia: 'rgba(29, 78, 216, 0.84)',
      gradTo: 'rgba(30, 27, 75, 0.94)',
      glow: 'rgba(96, 165, 250, 0.52)',
      accent: '#bfdbfe',
    };
  }
  if (key.includes('photo') || key.includes('image') || key.includes('cut')) {
    return {
      gradFrom: 'rgba(236, 72, 153, 0.88)',
      gradVia: 'rgba(168, 85, 247, 0.82)',
      gradTo: 'rgba(88, 28, 135, 0.94)',
      glow: 'rgba(232, 121, 249, 0.52)',
      accent: '#fae8ff',
    };
  }
  if (key.includes('folder')) {
    return {
      gradFrom: 'rgba(56, 189, 248, 0.82)',
      gradVia: 'rgba(14, 165, 233, 0.72)',
      gradTo: 'rgba(3, 105, 161, 0.88)',
      glow: 'rgba(56, 189, 248, 0.45)',
      accent: '#e0f2fe',
    };
  }
  if (key.includes('url') || key.includes('globe') || key.includes('link')) {
    return {
      gradFrom: 'rgba(14, 165, 233, 0.88)',
      gradVia: 'rgba(6, 182, 212, 0.80)',
      gradTo: 'rgba(15, 118, 110, 0.92)',
      glow: 'rgba(34, 211, 238, 0.50)',
      accent: '#ecfeff',
    };
  }
  return {
    gradFrom: 'rgba(99, 102, 241, 0.84)',
    gradVia: 'rgba(59, 130, 246, 0.78)',
    gradTo: 'rgba(30, 58, 138, 0.92)',
    glow: 'rgba(96, 165, 250, 0.46)',
    accent: '#ffffff',
  };
}

function render3DGlyph(kind: string, target: string, iconName: string, px: number, accent: string): React.ReactNode {
  const s = Math.max(18, Math.round(px * 0.46));
  const props = {
    size: s,
    strokeWidth: 2.1,
    color: accent,
    style: { filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.42))' },
  };
  const key = `${kind}:${target}:${iconName}`.toLowerCase();

  if (key.includes('explorer') || key.includes('folderopen')) return <FolderOpen {...props} />;
  if (key.includes('folder') && kind === 'folder') return <Folder {...props} />;
  if (key.includes('disk_folder')) return <HardDrive {...props} />;
  if (key.includes('terminal')) return <Terminal {...props} />;
  if (key.includes('taskmgr') || key.includes('cpu')) return <Cpu {...props} />;
  if (key.includes('tracker')) return <Activity {...props} />;
  if (key.includes('settings')) return <Settings {...props} />;
  if (key.includes('trash')) return <Trash2 {...props} />;
  if (key.includes('ai') || key.includes('sparkles')) return <Sparkles {...props} />;
  if (key.includes('note') || key.includes('sticky')) return <StickyNote {...props} />;
  if (key.includes('superdevice') || key.includes('connect')) return <MonitorSmartphone {...props} />;
  if (key.includes('calendar')) return <Calendar {...props} />;
  if (key.includes('calc')) return <Calculator {...props} />;
  if (key.includes('code')) return <Code2 {...props} />;
  if (key.includes('security')) return <ShieldCheck {...props} />;
  if (key.includes('scenarios')) return <Zap {...props} />;
  if (key.includes('photo')) return <Camera {...props} />;
  if (key.includes('cut')) return <Film {...props} />;
  if (key.includes('gamepad')) return <Gamepad2 {...props} />;
  if (key.includes('filecode')) return <FileCode {...props} />;
  if (key.includes('fileimage')) return <FileImage {...props} />;
  if (key.includes('filetext') || key.includes('office')) return <FileText {...props} />;
  if (key.includes('file')) return <File {...props} />;
  if (key.includes('globe')) return <Globe {...props} />;
  if (key.includes('link')) return <Link2 {...props} />;
  return <AppWindow {...props} />;
}

/**
 * Luma OS 2.0 3D Liquid Glass Desktop Icon
 * Multi-layered translucent refractive glass squircle with specular top-left rim,
 * curved optical gloss dome, volumetric glow, and elevated vector glyph.
 */
export const LumaDesktopIcon3D: React.FC<DesktopIcon3DProps> = React.memo(
  ({ kind, target, iconName, sizePx, isDark, shapeClass }) => {
    const pal = resolvePalette3D(kind, target, iconName);
    const radiusClass = shapeClass || 'rounded-[28%]';

    return (
      <div
        className={`relative w-full h-full ${radiusClass} flex items-center justify-center overflow-hidden transition-transform duration-200 group-hover:scale-[1.06] group-hover:-translate-y-0.5`}
        style={{
          background: `linear-gradient(145deg, ${pal.gradFrom} 0%, ${pal.gradVia} 52%, ${pal.gradTo} 100%)`,
          boxShadow: isDark
            ? `0 12px 26px -8px ${pal.glow}, 0 4px 10px rgba(0,0,0,0.48), inset 0 1.5px 1.5px rgba(255,255,255,0.62), inset 0 -2px 5px rgba(0,0,0,0.38)`
            : `0 10px 22px -6px ${pal.glow}, 0 3px 8px rgba(15,23,42,0.22), inset 0 1.5px 1.5px rgba(255,255,255,0.78), inset 0 -2px 5px rgba(15,23,42,0.24)`,
          border: '1px solid rgba(255,255,255,0.34)',
        }}
      >
        {/* Top curved Liquid Glass specular refraction dome */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[28%] -left-[18%] w-[136%] h-[68%] rounded-[50%]"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.14) 55%, rgba(255,255,255,0) 100%)',
          }}
        />
        {/* Bottom-right refractive caustic reflection */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[20%] -right-[15%] w-[80%] h-[55%] rounded-full blur-[6px]"
          style={{
            background: `radial-gradient(circle, ${pal.accent}55 0%, transparent 72%)`,
          }}
        />
        {/* Crisp inner frosted glass micro-bezel */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-[2px] ${radiusClass}`}
          style={{
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        />
        {/* Elevated 3D Vector Glyph */}
        <span className="relative z-10 flex items-center justify-center">
          {render3DGlyph(kind, target, iconName, sizePx, pal.accent)}
        </span>
      </div>
    );
  }
);
