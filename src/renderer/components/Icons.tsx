import type { SVGProps } from 'react';
import type { ProjectIcon } from '../../shared/project-icon';

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...rest }: P, children: React.ReactNode) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const IconPlus = (p: P) => base(p, <path d="M12 5v14M5 12h14" />);
export const IconMinus = (p: P) => base(p, <path d="M5 12h14" />);
export const IconFit = (p: P) => base(p, <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const IconFolder = (p: P) => base(p, <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />);
export const IconSettings = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>,
  );
export const IconSend = (p: P) => base(p, <path d="M5 12h14M13 6l6 6-6 6" />);
export const IconStop = (p: P) => base(p, <rect x="6" y="6" width="12" height="12" rx="2" />);
export const IconTerminal = (p: P) => base(p, <path d="M4 17l6-5-6-5M12 19h8" />);
export const IconRefresh = (p: P) => base(p, <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" />);
export const IconSearch = (p: P) =>
  base(
    p,
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>,
  );
export const IconMore = (p: P) =>
  base(
    p,
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>,
  );
export const IconChevron = (p: P) => base(p, <path d="M9 6l6 6-6 6" />);
export const IconCopy = (p: P) =>
  base(
    p,
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </>,
  );
export const IconGauge = (p: P) => base(p, <path d="M12 14l4-4M3.3 17a9 9 0 1 1 17.4 0" />);
export const IconInfo = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </>,
  );
export const IconTasks = (p: P) => base(p, <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />);
export const IconImage = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M21 16l-5-5-9 9" />
    </>,
  );
export const IconBranch = (p: P) =>
  base(
    p,
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="7" r="2" />
      <path d="M6 7v10M18 9c0 5-6 4-12 8" />
    </>,
  );
export const IconHelp = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01" />
    </>,
  );
export const IconX = (p: P) => base(p, <path d="M6 6l12 12M18 6L6 18" />);
export const IconShield = (p: P) => base(p, <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />);
export const IconCpu = (p: P) =>
  base(
    p,
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </>,
  );
export const IconSpark = (p: P) => base(p, <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />);
export const IconCheck = (p: P) => base(p, <path d="M5 12l5 5L20 7" />);
export const IconDashboard = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </>,
  );
export const IconWorkflow = (p: P) =>
  base(
    p,
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="12" cy="18" r="2.5" />
      <path d="M8 7.5l3 8M16 7.5l-3 8" />
    </>,
  );
export const IconTaskList = (p: P) =>
  base(
    p,
    <>
      <path d="M4 6h16M4 12h10M4 18h7" />
      <circle cx="18" cy="16" r="3" />
    </>,
  );
export const IconFile = (p: P) => base(p, <path d="M6 3h8l4 4v14H6zM14 3v4h4" />);
export const IconFiles = (p: P) =>
  base(
    p,
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M8 13h8" />
    </>,
  );
export const IconUser = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>,
  );
export const IconSun = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>,
  );
export const IconMoon = (p: P) => base(p, <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />);
export const IconMonitor = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>,
  );
export const IconPalette = (p: P) =>
  base(
    p,
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" />
      <circle cx="7.5" cy="11" r="1" />
      <circle cx="10" cy="7.5" r="1" />
      <circle cx="14.5" cy="7.5" r="1" />
    </>,
  );
export const IconSliders = (p: P) => base(p, <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4" />);
export const IconKey = (p: P) =>
  base(
    p,
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
    </>,
  );
export const IconPlug = (p: P) => base(p, <path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5" />);
export const IconHook = (p: P) => base(p, <path d="M12 3v10a4 4 0 1 1-4-4M12 3l3 3M12 3L9 6" />);
export const IconCube = (p: P) =>
  base(
    p,
    <>
      <path d="M12 2l9 5v10l-9 5-9-5V7z" />
      <path d="M3 7l9 5 9-5M12 12v10" />
    </>,
  );
export const IconStethoscope = (p: P) =>
  base(
    p,
    <>
      <path d="M5 3v6a5 5 0 0 0 10 0V3M10 14v2a5 5 0 0 0 10 0v-2" />
      <circle cx="20" cy="12" r="2" />
    </>,
  );
export const IconMic = (p: P) =>
  base(
    p,
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>,
  );
export const IconSpeaker = (p: P) => base(p, <path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />);
export const IconVideo = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="M16 10l5-3v10l-5-3" />
    </>,
  );
export const IconDownload = (p: P) => base(p, <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />);
export const IconContainer = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="7" width="18" height="12" rx="2" />
      <path d="M7 7V5h10v2M7 11v4M11 11v4M15 11v4" />
    </>,
  );
export const IconPaperclip = (p: P) => base(p, <path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3l7.5-7.5" />);
export const IconGlobe = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>,
  );
export const IconCheckCircle = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12l3 3 5-6" />
    </>,
  );
export const IconCircle = (p: P) => base(p, <circle cx="12" cy="12" r="8" />);
export const IconAlert = (p: P) => base(p, <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />);
export const IconPause = (p: P) => base(p, <path d="M9 5v14M15 5v14" />);
export const IconPlay = (p: P) => base(p, <path d="M7 4l13 8-13 8z" />);
export const IconSkip = (p: P) => base(p, <path d="M5 5l10 7-10 7zM19 5v14" />);
export const IconRetry = (p: P) => base(p, <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />);
export const IconEdit = (p: P) => base(p, <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />);
export const IconLogout = (p: P) => base(p, <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />);
export const IconArrowRight = (p: P) => base(p, <path d="M5 12h14M13 6l6 6-6 6" />);
export const IconHome = (p: P) => base(p, <path d="M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5" />);
export const IconChat = (p: P) => base(p, <path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5" />);
/** Lịch sử: a clock with a back arrow. */
export const IconHistory = (p: P) => base(p, <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5M12 7v5l3 2" />);
/** Filter / sort menu. */
export const IconFilter = (p: P) => base(p, <path d="M4 6h16M7 12h10M10 18h4" />);
/** Thùng rác. */
export const IconTrash = (p: P) => base(p, <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />);
/** Khôi phục (undo arrow). */
export const IconRestore = (p: P) => base(p, <path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />);
/** Thư viện: stacked pictures. */
export const IconLibrary = (p: P) =>
  base(
    p,
    <>
      <rect x="7" y="7" width="14" height="13" rx="2" />
      <path d="M17 4H5a2 2 0 0 0-2 2v11M7 17l4-4 3 3 2-2 5 5" />
      <circle cx="16" cy="11" r="1.3" />
    </>,
  );
/** Lưu trữ (database cylinder). */
export const IconDatabase = (p: P) =>
  base(
    p,
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>,
  );
/** Âm thanh (note). */
export const IconAudio = (p: P) => base(p, <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />);
/** Tag. */
export const IconTag = (p: P) => base(p, <path d="M3 12V4h8l10 10-8 8zM7.5 8.5h.01" />);

// ---------- project icons (src/shared/project-icon.ts ids) ----------
const IconTypeScript = (p: P) =>
  base(
    p,
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M7 11h6M10 11v7M19 11.5c-.5-.6-1.2-1-2-1-1.1 0-2 .7-2 1.7 0 2.3 4 1.4 4 3.8 0 1-.9 1.8-2.1 1.8-.9 0-1.6-.4-2.1-1" />
    </>,
  );
const IconNode = (p: P) => base(p, <path d="M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4zM12 8v8M9 10.5l3-2.5 3 2.5" />);
const IconPython = (p: P) =>
  base(
    p,
    <>
      <path d="M12 3c-3 0-4 1-4 3v2.5h5M8 8.5H6c-2 0-3 1.5-3 3.5s1 3.5 3 3.5h2V13c0-1.5 1-2.5 2.5-2.5h3c1.5 0 2.5-1 2.5-2.5V6c0-2-1-3-4-3z" />
      <path d="M12 21c3 0 4-1 4-3v-2.5h-5M16 15.5h2c2 0 3-1.5 3-3.5s-1-3.5-3-3.5h-2" />
      <path d="M10.5 5.5h.01M13.5 18.5h.01" />
    </>,
  );
const IconRust = (p: P) =>
  base(
    p,
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1M9 15V9h3.5a1.75 1.75 0 0 1 0 3.5H9M12 12.5l2.5 2.5" />
    </>,
  );
const IconGo = (p: P) => base(p, <path d="M2 10h5M3 13h4M4 16h3M21 12.5a5.5 5.5 0 1 1-1.6-3.9M15.5 12.5H21" />);
const IconJava = (p: P) => base(p, <path d="M5 11h11v4a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 12h1.5a2 2 0 0 1 0 4H16M9 3c-1 1.5 1 2.5 0 4.5M12.5 3c-1 1.5 1 2.5 0 4.5M4 21.5h14" />);
const IconDotnet = (p: P) => base(p, <path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12zM9 15V9l6 6V9" />);
const IconFlutter = (p: P) => base(p, <path d="M14.5 2.5H20l-11 11-2.8-2.8zM14.5 11.5H20l-5.5 5.5 3 3h-5.5l-3-3z" />);
const IconRuby = (p: P) => base(p, <path d="M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 4L12 20M14.5 4L12 20M7 4l2.5 5M17 4l-2.5 5" />);
const IconPhp = (p: P) =>
  base(
    p,
    <>
      <ellipse cx="12" cy="12" rx="10" ry="6.5" />
      <path d="M6.5 15l1.2-6h2a1.5 1.5 0 0 1 0 3H7.1M11 8l-1.4 7M10.8 11h2.4l-.8 4M15 15l1.2-6h2a1.5 1.5 0 0 1 0 3h-2.6" />
    </>,
  );
const IconCpp = (p: P) => base(p, <path d="M11 7.5A5 5 0 1 0 11 16.5M13 12h4M15 10v4M18 12h4M20 10v4" />);
const IconDocker = (p: P) => base(p, <path d="M2.5 12.5h17c1 0 2-.6 2.5-1.5-1-.6-2-.5-2.5 0 0-1.5-1-2.5-1.5-3-1 1-1 2.5-.5 3.5M2.5 12.5c0 4 3 7 8 7 5.5 0 8.5-3 9.5-7M5 9.5h3v3H5zM8 9.5h3v3H8zM11 9.5h3v3h-3zM8 6.5h3v3H8zM11 6.5h3v3h-3z" />);

const PROJECT_GLYPH: Record<ProjectIcon, (p: P) => React.ReactElement> = {
  folder: IconFolder,
  typescript: IconTypeScript,
  node: IconNode,
  python: IconPython,
  rust: IconRust,
  go: IconGo,
  java: IconJava,
  dotnet: IconDotnet,
  flutter: IconFlutter,
  ruby: IconRuby,
  php: IconPhp,
  cpp: IconCpp,
  docker: IconDocker,
};

/** The SVG of a project icon id (unknown ids draw a folder). */
export function ProjectGlyph({ id, ...p }: P & { id: ProjectIcon }) {
  const Glyph = PROJECT_GLYPH[id] ?? IconFolder;
  return <Glyph {...p} />;
}
