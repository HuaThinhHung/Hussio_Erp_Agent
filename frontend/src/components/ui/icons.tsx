/**
 * Bộ icon HUSSIO — wrapper FontAwesome (free) thay cho lucide-react.
 *
 * Mục tiêu: ĐỒNG BỘ toàn app qua MỘT nơi. Các component vẫn viết như cũ:
 *   import { Package, TrendingUp } from '@/components/ui/icons';
 *   <Package className="w-4 h-4" />        // size theo Tailwind w-/h-
 *   <Loader2 className="w-4 h-4 animate-spin" />
 * Prop `strokeWidth` (di sản lucide) được chấp nhận & bỏ qua (icon FA là dạng đặc).
 *
 * Đổi 1 icon → chỉ sửa ánh xạ ở file này.
 */
import { FontAwesomeIcon, type FontAwesomeIconProps } from '@fortawesome/react-fontawesome';
import { config, type IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faChartLine, faCircleExclamation, faTriangleExclamation, faRightLeft, faAward,
  faChartColumn, faBell, faBoxesStacked, faBrain, faCalendarDays, faCircleCheck,
  faSquareCheck, faChevronRight, faClock, faDollarSign, faDownload, faEye, faEyeSlash,
  faFileExcel, faFire, faGlobe, faInbox, faTableColumns, faLightbulb, faSpinner, faLock,
  faRightToBracket, faRightFromBracket, faBullhorn, faBars, faComment, faMinus,
  faArrowPointer, faBox, faBoxArchive, faAnglesLeft, faAnglesRight, faPercent,
  faArrowsRotate, faRotateRight, faMagnifyingGlass, faPaperPlane, faShieldHalved,
  faBagShopping, faCartShopping, faSnowflake, faWandMagicSparkles, faSeedling, faStop,
  faStethoscope, faStore, faBullseye, faArrowTrendDown, faArrowTrendUp, faUser, faUsers,
  faWallet, faXmark, faCircleXmark, faBolt,
} from '@fortawesome/free-solid-svg-icons';
import { faFacebookF, faTiktok } from '@fortawesome/free-brands-svg-icons';

// Tự nạp CSS thủ công ở layout (tránh icon "nhảy" cỡ lúc tải — FOUC)
config.autoAddCss = false;

/** Props giống lucide: nhận mọi prop của FontAwesome + `strokeWidth` (di sản, bỏ qua). */
export type IconProps = Omit<Partial<FontAwesomeIconProps>, 'icon'> & { strokeWidth?: number };

/** Tạo 1 component icon từ định nghĩa FontAwesome, giữ API giống lucide */
function icon(def: IconDefinition, name: string) {
  const Cmp = ({ strokeWidth: _sw, ...rest }: IconProps) => (
    <FontAwesomeIcon icon={def} {...rest} />
  );
  Cmp.displayName = name;
  return Cmp;
}

// ── Ánh xạ tên (lucide) → icon FontAwesome ──────────────────────────
export const Activity        = icon(faChartLine,         'Activity');
export const AlertCircle     = icon(faCircleExclamation, 'AlertCircle');
export const AlertTriangle   = icon(faTriangleExclamation, 'AlertTriangle');
export const ArrowLeftRight  = icon(faRightLeft,         'ArrowLeftRight');
export const Award           = icon(faAward,             'Award');
export const BarChart3       = icon(faChartColumn,       'BarChart3');
export const Bell            = icon(faBell,              'Bell');
export const Boxes           = icon(faBoxesStacked,      'Boxes');
export const BrainCircuit    = icon(faBrain,             'BrainCircuit');
export const CalendarDays    = icon(faCalendarDays,      'CalendarDays');
export const CheckCircle2    = icon(faCircleCheck,       'CheckCircle2');
export const CheckSquare     = icon(faSquareCheck,       'CheckSquare');
export const ChevronRight    = icon(faChevronRight,      'ChevronRight');
export const Clock           = icon(faClock,             'Clock');
export const DollarSign      = icon(faDollarSign,        'DollarSign');
export const Download        = icon(faDownload,          'Download');
export const Eye             = icon(faEye,               'Eye');
export const EyeOff          = icon(faEyeSlash,          'EyeOff');
export const Facebook        = icon(faFacebookF,         'Facebook');
export const FileSpreadsheet = icon(faFileExcel,         'FileSpreadsheet');
export const Flame           = icon(faFire,              'Flame');
export const Globe           = icon(faGlobe,             'Globe');
export const Inbox           = icon(faInbox,             'Inbox');
export const LayoutDashboard = icon(faTableColumns,      'LayoutDashboard');
export const Lightbulb       = icon(faLightbulb,         'Lightbulb');
export const Loader2         = icon(faSpinner,           'Loader2');
export const Lock            = icon(faLock,              'Lock');
export const LogIn           = icon(faRightToBracket,    'LogIn');
export const LogOut          = icon(faRightFromBracket,  'LogOut');
export const Megaphone       = icon(faBullhorn,          'Megaphone');
export const Menu            = icon(faBars,              'Menu');
export const MessageSquare   = icon(faComment,           'MessageSquare');
export const Minus           = icon(faMinus,             'Minus');
export const MousePointerClick = icon(faArrowPointer,    'MousePointerClick');
export const Music2          = icon(faTiktok,            'Music2'); // kênh TikTok → logo TikTok thật
export const Package         = icon(faBox,               'Package');
export const PackageX        = icon(faBoxArchive,        'PackageX');
export const PanelLeftClose  = icon(faAnglesLeft,        'PanelLeftClose');
export const PanelLeftOpen   = icon(faAnglesRight,       'PanelLeftOpen');
export const Percent         = icon(faPercent,           'Percent');
export const RefreshCw       = icon(faArrowsRotate,      'RefreshCw');
export const RotateCw        = icon(faRotateRight,       'RotateCw');
export const Search          = icon(faMagnifyingGlass,   'Search');
export const Send            = icon(faPaperPlane,        'Send');
export const ShieldCheck     = icon(faShieldHalved,      'ShieldCheck');
export const ShoppingBag     = icon(faBagShopping,       'ShoppingBag');
export const ShoppingCart    = icon(faCartShopping,      'ShoppingCart');
export const Snowflake       = icon(faSnowflake,         'Snowflake');
export const Sparkles        = icon(faWandMagicSparkles, 'Sparkles');
export const Sprout          = icon(faSeedling,          'Sprout');
export const Square          = icon(faStop,              'Square');
export const Stethoscope     = icon(faStethoscope,       'Stethoscope');
export const Store           = icon(faStore,             'Store');
export const Target          = icon(faBullseye,          'Target');
export const TrendingDown    = icon(faArrowTrendDown,    'TrendingDown');
export const TrendingUp      = icon(faArrowTrendUp,      'TrendingUp');
export const User            = icon(faUser,              'User');
export const Users           = icon(faUsers,             'Users');
export const Wallet          = icon(faWallet,            'Wallet');
export const X               = icon(faXmark,             'X');
export const XCircle         = icon(faCircleXmark,       'XCircle');
export const Zap             = icon(faBolt,              'Zap');
