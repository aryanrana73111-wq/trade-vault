import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { FeatureItem } from '@/config/featuresNavigation';

interface FeatureCardProps {
  feature: FeatureItem;
  onClick?: () => void;
}

export const FeatureCard: React.FC<FeatureCardProps> = ({ feature, onClick }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const Icon = feature.icon;

  const isActive = location.pathname === feature.path || 
    (feature.path !== '/dashboard' && feature.path !== '/' && location.pathname.startsWith(feature.path));

  const handleClick = () => {
    if (onClick) onClick();
    navigate(feature.path);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      style={
        isActive
          ? {
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              boxShadow: '0 2px 12px var(--accent-soft)',
            }
          : undefined
      }
      className={`group relative flex min-h-[140px] w-full flex-col justify-between rounded-2xl border p-4 sm:p-5 text-left transition-all duration-200 cursor-pointer active:scale-[0.98] ${
        isActive
          ? 'shadow-sm'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[var(--accent-border)] hover:shadow-md dark:hover:shadow-slate-950/50'
      }`}
    >
      <div className="flex items-start justify-between w-full gap-2">
        <div
          style={
            isActive
              ? { backgroundColor: 'var(--accent)', color: 'var(--accent-foreground)' }
              : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
          }
          className="rounded-xl p-3 transition-colors shadow-xs"
        >
          <Icon size={24} strokeWidth={1.8} />
        </div>

        <div className="flex items-center gap-1.5">
          {feature.badge && (
            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-mono">
              {feature.badge}
            </span>
          )}
          <div className="p-1 rounded-lg text-slate-300 dark:text-slate-600 group-hover:text-[var(--accent)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all">
            <ArrowUpRight className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center gap-2">
          <h3
            style={isActive ? { color: 'var(--accent)' } : undefined}
            className={`text-sm sm:text-base font-bold transition-colors ${
              isActive
                ? ''
                : 'text-slate-900 dark:text-white group-hover:text-[var(--accent)]'
            }`}
          >
            {feature.title}
          </h3>
          {isActive && (
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--accent)' }} />
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
          {feature.description}
        </p>
      </div>
    </button>
  );
};
