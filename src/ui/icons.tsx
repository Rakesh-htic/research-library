// One icon set for the whole app (Lucide, stroke icons). Use <Ico icon={X} /> so size and stroke stay consistent.
import type { LucideIcon } from 'lucide-react';

export function Ico({ icon: C, size = 16, label, className }: { icon: LucideIcon; size?: number; label?: string; className?: string }) {
  return <C size={size} strokeWidth={1.75} className={className ? `ico ${className}` : 'ico'} {...(label ? { 'aria-label': label, role: 'img' } : { 'aria-hidden': true })} />;
}
export type { LucideIcon };
export {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Crop,
  Download,
  Eraser,
  ExternalLink,
  FileText,
  GripVertical,
  Highlighter,
  History,
  Info,
  LayoutTemplate,
  List,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  PanelLeft,
  PanelsTopLeft,
  PenLine,
  PenTool,
  Play,
  Plus,
  Bookmark,
  Pin,
  Redo2,
  Settings,
  Strikethrough,
  Tags,
  TextQuote,
  Trash2,
  UserPlus,
  Users,
  TriangleAlert,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
