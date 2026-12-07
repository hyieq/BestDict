import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

type Choice = { value: string; label: string; action?: boolean };

export default function ChoiceMenu({ label, value, choices, onChange, icon, className = '', align = 'start', disabled = false }: {
  label: string; value: string; choices: Choice[]; onChange(value: string): void;
  icon?: ReactNode; className?: string; align?: 'start' | 'end'; disabled?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const expanded = open && !disabled;
  function close() { setOpen(false); trigger.current?.focus(); }

  useLayoutEffect(() => {
    if (!expanded) return;
    const position = () => {
      const popup = menu.current;
      if (!popup) return;
      popup.style.transform = '';
      const bounds = popup.getBoundingClientRect();
      popup.style.maxHeight = `${Math.max(0, Math.min(320, innerHeight - bounds.top - 8))}px`;
      const offset = bounds.left < 8 ? 8 - bounds.left : bounds.right > innerWidth - 8 ? innerWidth - 8 - bounds.right : 0;
      popup.style.transform = `translateX(${offset}px)`;
    };
    position();
    (menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]') || menu.current?.querySelector<HTMLButtonElement>('button'))?.focus();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [expanded, choices.length]);

  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const blur = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('blur', blur);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('blur', blur); };
  }, [expanded]);

  return <div ref={root} className={`choice-picker ${className}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }} onKeyDown={event => {
    if (expanded && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <button ref={trigger} type="button" className="choice-trigger" data-value={value} aria-label={label} aria-haspopup="menu" aria-expanded={expanded} aria-controls={id}
      disabled={disabled} onClick={() => setOpen(current => !current)} onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); setOpen(true); }
      }}>
      {icon}<span>{choices.find(choice => choice.value === value)?.label || label}</span><ChevronDown size={12} aria-hidden="true" />
    </button>
    {expanded && <div ref={menu} id={id} className={`ai-style-menu choice-menu align-${align}`} role="menu" aria-label={label} onKeyDown={event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }}>
      {choices.map(choice => <button type="button" key={choice.value} data-value={choice.value} role={choice.action ? 'menuitem' : 'menuitemradio'}
        aria-checked={choice.action ? undefined : choice.value === value} tabIndex={-1} className={choice.action ? 'ai-style-manage' : undefined}
        onClick={() => { close(); onChange(choice.value); }}>
        <span>{choice.label}</span>{!choice.action && choice.value === value && <Check size={14} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
