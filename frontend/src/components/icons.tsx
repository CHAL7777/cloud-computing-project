// Inline SVG icons: no icon font or image requests.
import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Stroke icon on a 24px grid. `className` defaults to size-5; pass one to override. */
function icon(paths: ReactNode, defaultSize = "size-5") {
  const Icon = ({ className = "", ...p }: IconProps) => (
    <svg viewBox="0 0 24 24" className={!className ? defaultSize : /\bsize-/.test(className) ? className : `${defaultSize} ${className}`} aria-hidden {...stroke} {...p}>
      {paths}
    </svg>
  );
  return Icon;
}

export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-g)" />
      <path d="M12 10.5v11l9-5.5z" fill="#fff" />
      <path d="M8 22.5c3 1.6 13 1.6 16 0" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export const PlayCircle = ({ className = "size-6", ...p }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden {...p}>
    <circle cx="12" cy="12" r="11" fill="#fff" />
    <path d="M10 8.5v7l5.5-3.5z" fill="#0b0b0f" />
  </svg>
);

export const GridIcon = ({ className = "size-3.5", ...p }: IconProps) => (
  <svg viewBox="0 0 16 16" className={className} aria-hidden fill="currentColor" {...p}>
    <rect x="1" y="1" width="6" height="6" rx="1.5" />
    <rect x="9" y="1" width="6" height="6" rx="1.5" />
    <rect x="1" y="9" width="6" height="6" rx="1.5" />
    <rect x="9" y="9" width="6" height="6" rx="1.5" />
  </svg>
);

export const UserIcon = ({ className = "size-5", ...p }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor" {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6z" />
  </svg>
);

export const PlayIcon = ({ className = "size-4", ...p }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor" {...p}>
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
  </svg>
);

export const ArrowRight = icon(<path d="M5 12h14M13 6l6 6-6 6" />, "size-4");
export const ArrowLeft = icon(<path d="M19 12H5M11 6l-6 6 6 6" />, "size-4");
export const ChevronRight = icon(<path d="M9 6l6 6-6 6" />, "size-4");
export const ChevronLeft = icon(<path d="M15 6l-6 6 6 6" />, "size-4");
export const ChevronDown = icon(<path d="M6 9l6 6 6-6" />, "size-4");
export const MenuIcon = icon(<path d="M4 7h16M4 12h16M4 17h16" />);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" />, "size-4");
export const SearchIcon = icon(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </>,
);
export const VideoIcon = icon(
  <>
    <rect x="3" y="6" width="13" height="12" rx="3" />
    <path d="M16 10l5-3v10l-5-3" />
  </>,
);
export const AudioIcon = icon(
  <>
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="3" y="14" width="5" height="6" rx="2" />
    <rect x="16" y="14" width="5" height="6" rx="2" />
  </>,
);
export const DocIcon = icon(
  <>
    <path d="M7 3h7l5 5v13H7z" />
    <path d="M14 3v5h5M10 13h6M10 17h6" />
  </>,
);
export const LockIcon = icon(
  <>
    <rect x="4" y="10" width="16" height="11" rx="3" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </>,
);
export const ClockIcon = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const UploadIcon = icon(
  <>
    <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </>,
);
export const DownloadIcon = icon(
  <>
    <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </>,
);
export const ExternalIcon = icon(<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />, "size-4");
export const SignalIcon = icon(<path d="M5 19v-3M10 19v-7M15 19V9M20 19V5" />, "size-4");
export const EyeIcon = icon(
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);
export const EyeOffIcon = icon(<path d="M4 4l16 16M10.6 6a9.6 9.6 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a17 17 0 0 1-2.7 3.4M6.6 7.4A16.5 16.5 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2" />);
export const PencilIcon = icon(<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />, "size-4");
export const AlertIcon = icon(
  <>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4M12 17.2v.1" />
  </>,
);
export const InfoIcon = icon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8v.1" />
  </>,
);
export const BookIcon = icon(
  <>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" />
    <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />
  </>,
);
export const SparkIcon = icon(<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />);
export const ShieldIcon = icon(
  <>
    <path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z" />
    <path d="M8.8 12l2.2 2.2 4.2-4.4" />
  </>,
);
export const FlagIcon = icon(<path d="M5 21V4M5 4h11l-2 4 2 4H5" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />, "size-4");
export const SpeedIcon = icon(
  <>
    <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
    <path d="M12 13l4-4" />
  </>,
);
