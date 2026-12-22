import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...rest }: P, children: React.ReactNode) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const IconPlus = (p: P) => base(p, <path d="M12 5v14M5 12h14" />);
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
