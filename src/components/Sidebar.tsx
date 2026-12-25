import React from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Calculator,
  CalendarDays,
  ClipboardList,
  Compass,
  Cpu,
  Database,
  FileCheck2,
  FileEdit,
  FileText,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  LogIn,
  LogOut,
  MessageSquareQuote,
  Mic,
  Network,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Scale,
  ScanSearch,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sigma,
  Sparkles,
  Telescope,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AppRoute } from '../types';
import { BrandLogo } from './BrandLogo';
import { DeveloperCredit } from './DeveloperCredit';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeRoute: AppRoute;
  onSelect: (route: AppRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  sessionLabel?: string;
  isSignedIn?: boolean;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
  counts: {
    reports: number;
    collections: number;
    notes: number;
  };
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeKey?: 'reports' | 'collections' | 'notes';
  }>;
}> = [
  {
    title: 'Workspace',
    items: [
      { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'research', label: 'Deep Research', icon: Compass, badgeKey: 'reports' },
      { id: 'debate', label: 'AI Debate Arena', icon: Scale },
      { id: 'voice', label: 'Voice Assistant', icon: Mic },
    ],
  },
  {
    title: 'Research Intelligence',
    items: [
      { id: 'nlp', label: 'NLP Laboratory', icon: FlaskConical },
      { id: 'rag', label: 'Knowledge Base', icon: Database, badgeKey: 'collections' },
      { id: 'graph', label: 'Knowledge Graph', icon: Network },
      { id: 'academic', label: 'Academic Research', icon: GraduationCap },
      { id: 'gaps', label: 'Gap Finder', icon: Telescope },
      { id: 'factcheck', label: 'Fact Checker', icon: ShieldCheck },
      { id: 'playground', label: 'Model Playground', icon: Cpu },
      { id: 'supervisor', label: 'Research Supervisor', icon: Sparkles },
      { id: 'slr', label: 'Systematic Review', icon: ListChecks },
      { id: 'methodology', label: 'Methodology Builder', icon: ClipboardList },
    ],
  },
  {
    title: 'Scientific Laboratory',
    items: [
      { id: 'stats', label: 'Statistical Analysis', icon: Calculator },
      { id: 'analytics', label: 'Data Analytics', icon: BarChart3 },
      { id: 'hypothesis', label: 'Hypothesis Testing', icon: FlaskConical },
      { id: 'datasets', label: 'Dataset Discovery', icon: Database },
      { id: 'experiments', label: 'Experiment Designer', icon: ClipboardList },
      { id: 'equations', label: 'Equation Workspace', icon: Sigma },
      { id: 'trends', label: 'Trend Intelligence', icon: TrendingUp },
      { id: 'bias', label: 'Bias Detector', icon: AlertTriangle },
      { id: 'evaluation', label: 'IR Evaluation Suite', icon: BarChart3 },
    ],
  },
  {
    title: 'Academic Productivity',
    items: [
      { id: 'paper', label: 'Paper Studio', icon: FileEdit },
      { id: 'peerreview', label: 'AI Peer Reviewer', icon: FileCheck2 },
      { id: 'citations', label: 'Citation Manager', icon: BookMarked },
      { id: 'originality', label: 'Originality Checker', icon: ScanSearch },
      { id: 'journals', label: 'Journal Finder', icon: BookOpen },
      { id: 'slides', label: 'Presentation Studio', icon: Presentation },
      { id: 'poster', label: 'Poster Generator', icon: LayoutTemplate },
      { id: 'study', label: 'Study Assistant', icon: BookOpenCheck },
      { id: 'viva', label: 'Viva Simulator', icon: MessageSquareQuote },
      { id: 'multimodal', label: 'Multimodal Analyzer', icon: FileText },
    ],
  },
  {
    title: 'Project Management',
    items: [
      { id: 'workspace', label: 'Projects & Notes', icon: FolderKanban, badgeKey: 'notes' },
      { id: 'calendar', label: 'Research Calendar', icon: CalendarDays },
      { id: 'monitoring', label: 'Topic Monitoring', icon: Bell },
    ],
  },
  {
    title: 'System',
    items: [
      { id: 'diagnostics', label: 'System Diagnostics', icon: Activity },
      { id: 'security', label: 'Security Center', icon: Shield },
      { id: 'ethics', label: 'Research Ethics', icon: ShieldAlert },
      { id: 'appearance', label: '12 Themes & 3D Lab', icon: Palette },
      { id: 'account', label: 'Account Settings', icon: UserIcon },
      { id: 'settings', label: 'App Settings', icon: Settings },
      { id: 'docs', label: 'Documentation', icon: BookOpen },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  onSelect,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  sessionLabel = 'Authenticated Session',
  isSignedIn = false,
  onOpenAuth,
  onSignOut,
  counts,
}) => {
  const renderNav = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && collapsed;
    return (
      <div className="flex flex-col h-full glass-panel border-r lg:border border-white/30 dark:border-white/15 lg:rounded-[22px] lg:overflow-hidden safe-pt safe-pb">
        <div
          className={`h-14 ${
            compact ? 'px-2 justify-center' : 'px-4 justify-between'
          } flex items-center border-b border-white/25 dark:border-white/10 shrink-0`}
        >
          <button
            type="button"
            onClick={() => {
              onSelect('overview');
              onCloseMobile();
            }}
            title="ResearchMind AI — Discover. Analyze. Innovate."
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
          >
            {compact ? (
              <BrandLogo variant="monogram" size={32} />
            ) : (
              <BrandLogo variant="horizontal" size={30} />
            )}
          </button>
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/60"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            onToggleCollapse &&
            !compact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/40 dark:hover:bg-slate-800/50"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        <nav className={`flex-1 overflow-y-auto ${compact ? 'px-2' : 'px-3'} py-3 space-y-4`}>
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              {!compact && (
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500/80 dark:text-slate-400/80">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                const count = item.badgeKey ? counts[item.badgeKey] : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      onSelect(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center ${
                      compact ? 'justify-center px-2' : 'justify-between px-2.5'
                    } gap-2 py-1.5 rounded-xl text-[12.5px] font-medium transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-cyan-500/22 via-blue-500/18 to-violet-500/18 text-blue-900 dark:text-cyan-200 border border-cyan-400/40 shadow-[0_4px_18px_-6px_rgba(6,182,212,0.5),inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'text-slate-800 dark:text-slate-200/90 border border-transparent hover:bg-white/20 dark:hover:bg-white/8 hover:border-white/20'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 opacity-90" />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </span>
                    {!compact && count > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="px-3 py-3 border-t border-white/25 dark:border-white/10 shrink-0 space-y-2">
          <PWAInstallButton compact={compact} className="w-full" />
          {compact ? (
            <div className="flex flex-col items-center gap-1">
              {isSignedIn && onSignOut ? (
                <button type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out" className="w-full flex items-center justify-center p-2 rounded-lg text-rose-500 hover:bg-rose-500/10">
                  <LogOut className="w-4 h-4" />
                </button>
              ) : (
                onOpenAuth && (
                  <button type="button" onClick={onOpenAuth} title="Sign in" aria-label="Sign in" className="w-full flex items-center justify-center p-2 rounded-lg text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10">
                    <LogIn className="w-4 h-4" />
                  </button>
                )
              )}
              {onToggleCollapse && (
                <button type="button" onClick={onToggleCollapse} aria-label="Expand sidebar" title="Expand sidebar" className="w-full flex items-center justify-center p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/40 dark:hover:bg-slate-800/50">
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5 px-1">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 text-[11.5px] text-slate-600 dark:text-slate-400 truncate">{sessionLabel}</div>
                {isSignedIn && onSignOut ? (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onSignOut();
                    }}
                    title="Sign Out"
                    aria-label="Sign Out"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" /> Sign Out
                  </button>
                ) : (
                  onOpenAuth && (
                    <button type="button" onClick={() => { onOpenAuth(); onCloseMobile(); }} className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-400 hover:underline shrink-0">
                      <LogIn className="w-3.5 h-3.5" /> Sign in
                    </button>
                  )
                )}
              </div>
              <DeveloperCredit size="xs" align="left" className="opacity-90" />
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className={`hidden lg:block ${collapsed ? 'w-16' : 'w-64'} shrink-0 h-full transition-[width] duration-200 ease-out`}>
        {renderNav(false)}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onCloseMobile} />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{renderNav(true)}</aside>
        </div>
      )}
    </>
  );
};
