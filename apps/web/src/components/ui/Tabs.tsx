import { Tabs as RTabs } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface TabItem {
  value: string;
  label: ReactNode;
  content: ReactNode;
}

export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  label,
}: {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  label: string;
}) {
  return (
    <RTabs.Root value={value} defaultValue={defaultValue ?? items[0]?.value} onValueChange={onValueChange}>
      <RTabs.List aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
        {items.map((it) => (
          <RTabs.Trigger
            key={it.value}
            value={it.value}
            className={cn(
              '-mb-px h-10 shrink-0 border-b-2 border-transparent px-3 text-sm font-medium text-ink-muted transition-colors duration-150',
              'hover:text-ink data-[state=active]:border-action data-[state=active]:text-ink',
            )}
          >
            {it.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {items.map((it) => (
        <RTabs.Content key={it.value} value={it.value} className="pt-4 focus-visible:outline-none">
          {it.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}
