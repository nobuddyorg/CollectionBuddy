import React from 'react';

export enum IconType {
  Google,
  Check,
  Trash,
  Edit,
  Close,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Map,
  Gps,
  Frame,
  Photo,
  Download,
  Upload,
  Share,
  Calendar,
  Info,
  Fingerprint,
  Camera,
  Scissors,
  RotateLeft,
  RotateRight,
  Crop,
  CropFrame,
  Star,
  Sliders,
  Tag,
  Sparkles,
  ArrowRight,
}

interface IconProps extends React.SVGProps<SVGSVGElement> {
  icon: IconType;
}

const OUTLINE_SVG = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
} as const;

const ROUNDED_SVG = {
  ...OUTLINE_SVG,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const Icon: React.FC<IconProps> = ({ icon, ...props }) => {
  switch (icon) {
    case IconType.Google:
      return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" {...props}>
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
      );
    case IconType.Check:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      );
    case IconType.Trash:
      return (
        <svg {...OUTLINE_SVG} strokeLinecap="round" {...props}>
          <path d="M3 6h18" />
          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <path d="M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      );
    case IconType.Edit:
      return (
        <svg {...OUTLINE_SVG} strokeLinecap="round" {...props}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
        </svg>
      );
    case IconType.Close:
      return (
        <svg {...OUTLINE_SVG} {...props}>
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      );
    case IconType.ChevronLeft:
      return (
        <svg {...OUTLINE_SVG} {...props}>
          <path d="M15 18l-6-6 6-6" />
        </svg>
      );
    case IconType.ChevronRight:
      return (
        <svg {...OUTLINE_SVG} {...props}>
          <path d="M9 18l6-6-6-6" />
        </svg>
      );
    case IconType.Plus:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    case IconType.Search:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      );
    case IconType.Map:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
          <line x1="8" y1="2" x2="8" y2="18" />
          <line x1="16" y1="6" x2="16" y2="22" />
        </svg>
      );
    case IconType.Gps:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <circle cx="12" cy="12" r="10" />
          <line x1="22" x2="18" y1="12" y2="12" />
          <line x1="6" x2="2" y1="12" y2="12" />
          <line x1="12" y1="6" x2="12" y2="2" />
          <line x1="12" y1="22" x2="12" y2="18" />
        </svg>
      );
    case IconType.Frame:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="m21 21-6-6m6 6v-4m0 4h-4" />
          <path d="M3 3l6 6m-6-6v4m0-4h4" />
          <path d="M21 3l-6 6m6-6v4m0-4h-4" />
          {/* Points inward (+x): a negative run here draws off-canvas and the leg goes missing. */}
          <path d="M3 21l6-6m-6 6v-4m0 4h4" />
        </svg>
      );
    case IconType.Scissors:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" />
        </svg>
      );
    case IconType.RotateLeft:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
    case IconType.RotateRight:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
      );
    case IconType.Crop:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M6 2v14a2 2 0 0 0 2 2h14" />
          <path d="M18 22V8a2 2 0 0 0-2-2H2" />
        </svg>
      );
    case IconType.CropFrame:
      // The crop marks with a handle at two corners: a frame to drag, not one found for you.
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M6 2v14a2 2 0 0 0 2 2h14" />
          <path d="M18 22V8a2 2 0 0 0-2-2H2" />
          <rect x="4" y="4" width="4" height="4" rx="1" />
          <rect x="16" y="16" width="4" height="4" rx="1" />
        </svg>
      );
    case IconType.Star:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z" />
        </svg>
      );
    case IconType.Sliders:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
          <circle cx="15" cy="6" r="2" />
          <circle cx="9" cy="12" r="2" />
          <circle cx="17" cy="18" r="2" />
        </svg>
      );
    case IconType.Tag:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Z" />
          <circle cx="7.5" cy="7.5" r="1.5" />
        </svg>
      );
    case IconType.Camera:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      );
    case IconType.Photo:
      return (
        <svg {...ROUNDED_SVG} strokeWidth="1.5" {...props}>
          <rect x="3" y="4" width="18" height="16" rx="1.5" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="M3 16.5 8.5 12l4 3.5L16 13l5 4" />
        </svg>
      );
    case IconType.Download:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M12 3v11" />
          <path d="m7 10 5 5 5-5" />
          <path d="M4 19h16" />
        </svg>
      );
    case IconType.Upload:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M12 14V3" />
          <path d="m7 8 5-5 5 5" />
          <path d="M4 19h16" />
        </svg>
      );
    case IconType.Share:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.59 13.51 15.42 17.49" />
          <path d="M15.41 6.51 8.59 10.49" />
        </svg>
      );
    case IconType.Calendar:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case IconType.Info:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
    case IconType.Fingerprint:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
          <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
          <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
          <path d="M2 12a10 10 0 0 1 18-6" />
          <path d="M2 16h.01" />
          <path d="M21.8 16c.2-2 .131-5.354 0-6" />
          <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
          <path d="M8.65 22c.21-.66.45-1.32.57-2" />
          <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
        </svg>
      );
    case IconType.Sparkles:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M10 4 Q11 11 18 12 Q11 13 10 20 Q9 13 2 12 Q9 11 10 4Z" />
          <path d="M19 3v4" />
          <path d="M17 5h4" />
          <path d="M20 17v4" />
          <path d="M18 19h4" />
        </svg>
      );
    case IconType.ArrowRight:
      return (
        <svg {...ROUNDED_SVG} {...props}>
          <path d="M5 12h14" />
          <path d="M13 6l6 6-6 6" />
        </svg>
      );
    default: {
      // Compile error on an unhandled member; a numeric enum would otherwise fall through silently.
      const exhaustive: never = icon;
      void exhaustive;
      return null;
    }
  }
};

export default Icon;
