import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (nextOpen: boolean) => void;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Clean progressive-disclosure accordion ("Mniej na wierzchu, wszystko pod ręką").
 * Keeps secondary/advanced tools one calm tap away without cluttering the first screen.
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  subtitle,
  badge,
  icon,
  defaultOpen = false,
  open,
  onToggle,
  className = '',
  contentClassName = 'space-y-4',
  children,
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const contentId = useId();
  const isControlled = typeof open === 'boolean';
  const isOpen = isControlled ? open : internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (!isControlled) {
      setInternalOpen(next);
    }
    onToggle?.(next);
  };

  return (
    <section
      className={`glass-card rounded-3xl overflow-hidden min-w-0 ${className}`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={handleToggle}
        className="w-full min-h-[60px] px-5 py-4 flex items-center justify-between gap-3.5 text-left hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          {icon && (
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0"
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-white tracking-tight truncate">
                {title}
              </h2>
              {badge && (
                <span className="inline-flex items-center rounded-full bg-white/[0.07] border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 shrink-0">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-zinc-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id={contentId}
          className={`px-5 pb-5 pt-3 border-t border-white/[0.08] min-w-0 ${contentClassName}`}
        >
          {children}
        </div>
      )}
    </section>
  );
};
