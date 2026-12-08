import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { fmtNumber } from '../../lib/format';
import { Popover } from '../ui/overlays';
import { Checkbox } from '../ui/fields';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/states';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- generic parameters must match the library
  interface ColumnMeta<TData, TValue> {
    /** Right-aligns numbers with tabular figures. */
    numeric?: boolean;
    /** Shows a text filter under the header. */
    filterable?: boolean;
  }
}

interface DataTableBaseProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  /** Visible caption for screen readers and the table's purpose. */
  caption: string;
  getRowId?: (row: T) => string;
  onRowClick?: (row: T) => void;
  initialSorting?: SortingState;
  initialHidden?: string[];
  /** Rows above this count are virtualised (only visible rows are rendered). */
  virtualizeAbove?: number;
  maxHeight?: number;
  density?: 'compact' | 'comfortable';
  empty?: ReactNode;
  toolbar?: ReactNode;
  /** Total matches on the server, including rows not loaded yet. */
  totalCount?: number;
}

export type DataTableProps<T> = DataTableBaseProps<T> &
  (
    | { sortingMode?: 'client'; sorting?: never; onSortingChange?: never }
    | { sortingMode: 'server'; sorting: SortingState; onSortingChange: (sorting: SortingState) => void }
  );

/**
 * Data table (PRD §13.5): sorting, per-column filters, column chooser, sticky header and virtual rows.
 * Compact 36 px rows by default on the web.
 */
export function DataTable<T>({
  data,
  columns,
  caption,
  getRowId,
  onRowClick,
  initialSorting = [],
  initialHidden = [],
  virtualizeAbove = 150,
  maxHeight = 560,
  density = 'compact',
  empty,
  toolbar,
  totalCount,
  sortingMode = 'client',
  sorting: remoteSorting,
  onSortingChange,
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const [localSorting, setSorting] = useState<SortingState>(initialSorting);
  const sorting = sortingMode === 'server' ? (remoteSorting ?? []) : localSorting;
  const contextId = useId();
  const partial = totalCount !== undefined && totalCount > data.length;
  const [filters, setFilters] = useState<ColumnFiltersState>([]);
  const [visibility, setVisibility] = useState<VisibilityState>(() =>
    Object.fromEntries(initialHidden.map((id) => [id, false])),
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnFilters: filters, columnVisibility: visibility },
    onSortingChange: (update) => {
      const next = typeof update === 'function' ? update(sorting) : update;
      if (sortingMode === 'server') onSortingChange?.(next);
      else setSorting(next);
    },
    manualSorting: sortingMode === 'server',
    onColumnFiltersChange: setFilters,
    onColumnVisibilityChange: setVisibility,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const rows = table.getRowModel().rows;
  const rowHeight = density === 'compact' ? 36 : 48;
  const virtual = rows.length > virtualizeAbove;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: virtual ? rows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });
  const items = virtual ? virtualizer.getVirtualItems() : [];
  const padTop = virtual && items.length ? items[0]!.start : 0;
  const padBottom = virtual && items.length ? virtualizer.getTotalSize() - items[items.length - 1]!.end : 0;
  const visibleRows = virtual ? items.map((i) => rows[i.index]!) : rows;
  const hasFilters = useMemo(
    () => table.getAllLeafColumns().some((c) => c.columnDef.meta?.filterable),
    [table],
  );
  const colCount = table.getVisibleLeafColumns().length;

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm text-ink-muted tabular" aria-live="polite">
          <p>{t('table.rows', { count: rows.length })}</p>
          {partial && (
            <p id={contextId} className="mt-0.5 max-w-[65ch] text-xs">
              {t('webTable.loaded', { loaded: fmtNumber(data.length), total: fmtNumber(totalCount) })}{' '}
              {t(sortingMode === 'client' ? 'webTable.partialSort' : 'webTable.serverSort')}
            </p>
          )}
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {toolbar}
          <Popover
            trigger={
              <Button variant="secondary" size="sm" icon={<Columns3 aria-hidden className="size-4" />}>
                {t('table.columns')}
              </Button>
            }
            className="w-56"
          >
            <div className="flex flex-col gap-2" role="group" aria-label={t('table.columns')}>
              {table
                .getAllLeafColumns()
                .filter((c) => c.getCanHide())
                .map((c) => (
                  <Checkbox
                    key={c.id}
                    label={headerText(c.columnDef.header, c.id)}
                    checked={c.getIsVisible()}
                    onCheckedChange={(v) => c.toggleVisibility(v)}
                  />
                ))}
            </div>
          </Popover>
        </div>
      </div>
      <div
        ref={scrollRef}
        className="overflow-auto rounded-[var(--radius-card)] border border-line bg-surface"
        style={{ maxHeight }}
      >
        <table
          aria-describedby={partial ? contextId : undefined}
          className="w-full border-separate border-spacing-0 text-sm"
        >
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-sunken">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  const numeric = h.column.columnDef.meta?.numeric;
                  return (
                    <th
                      key={h.id}
                      scope="col"
                      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}
                      className={cn(
                        'border-b border-line-strong px-3 py-2.5 align-bottom text-xs font-semibold text-ink-muted',
                        numeric ? 'text-end' : 'text-start',
                      )}
                    >
                      {h.isPlaceholder ? null : h.column.getCanSort() ? (
                        <button
                          type="button"
                          onClick={h.column.getToggleSortingHandler()}
                          className={cn(
                            'inline-flex items-center gap-1 hover:text-ink',
                            numeric && 'flex-row-reverse',
                          )}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === 'asc' ? (
                            <ArrowUp aria-hidden className="size-3.5" />
                          ) : sort === 'desc' ? (
                            <ArrowDown aria-hidden className="size-3.5" />
                          ) : (
                            <ArrowUpDown aria-hidden className="size-3.5 opacity-40" />
                          )}
                          {sort && (
                            <span className="sr-only">
                              {t(sort === 'asc' ? 'table.sortedAsc' : 'table.sortedDesc')}
                            </span>
                          )}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                      {hasFilters && h.column.columnDef.meta?.filterable && (
                        <input
                          type="search"
                          aria-label={t('table.filterColumn', {
                            column: headerText(h.column.columnDef.header, h.column.id),
                          })}
                          value={(h.column.getFilterValue() as string | undefined) ?? ''}
                          onChange={(e) => h.column.setFilterValue(e.target.value || undefined)}
                          className="mt-1.5 block h-7 w-full min-w-20 rounded-[4px] border border-line-input bg-surface px-2 text-xs font-normal text-ink"
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {padTop > 0 && (
              <tr aria-hidden>
                <td colSpan={colCount} style={{ height: padTop }} />
              </tr>
            )}
            {visibleRows.map((row, index) => (
              <tr
                key={row.id}
                data-index={virtual ? items[index]?.index : undefined}
                ref={virtual ? virtualizer.measureElement : undefined}
                onClick={
                  onRowClick
                    ? (e) => {
                        const target = e.target;
                        if (
                          target instanceof Element &&
                          target.closest('a,button,input,select,textarea,[role="button"],[role="checkbox"]')
                        )
                          return;
                        onRowClick(row.original);
                      }
                    : undefined
                }
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onRowClick(row.original);
                        }
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(
                  'group h-12',
                  density === 'compact' && 'md:h-9',
                  onRowClick && 'cursor-pointer hover:bg-action-soft focus-visible:bg-action-soft',
                )}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={cn(
                      'border-b border-line px-3 text-ink',
                      cell.column.columnDef.meta?.numeric && 'text-end tabular',
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {padBottom > 0 && (
              <tr aria-hidden>
                <td colSpan={colCount} style={{ height: padBottom }} />
              </tr>
            )}
          </tbody>
        </table>
        {rows.length === 0 &&
          (empty ?? <EmptyState>{data.length ? t('common.noResults') : t('table.empty')}</EmptyState>)}
      </div>
    </div>
  );
}

function headerText(header: unknown, fallback: string): string {
  return typeof header === 'string' ? header : fallback;
}
