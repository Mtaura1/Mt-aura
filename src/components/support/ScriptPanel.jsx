import { useMemo, useState } from 'react'
import { BookOpen, Search, Settings2, Sparkles, Wand2, X, Zap } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Skeleton } from '../ui'
import { cn } from '../../utils/format'
import { fillScriptVars, matchScriptScore } from './scriptVars'

export const SCRIPT_ICON_CLASS = {
  message: 'bg-sky-50 text-sky-600 ring-sky-200',
  gift: 'bg-emerald-50 text-emerald-600 ring-emerald-200',
  banknote: 'bg-teal-50 text-teal-600 ring-teal-200',
  truck: 'bg-orange-50 text-orange-600 ring-orange-200',
  package: 'bg-indigo-50 text-indigo-600 ring-indigo-200',
  heart: 'bg-rose-50 text-rose-600 ring-rose-200',
  alert: 'bg-amber-50 text-amber-600 ring-amber-200',
  search: 'bg-violet-50 text-violet-600 ring-violet-200',
  check: 'bg-green-50 text-green-600 ring-green-200',
  zap: 'bg-yellow-50 text-yellow-600 ring-yellow-200',
}

/** Slide-up library of canned responses above the reply composer. */
export default function ScriptPanel({
  open,
  scripts = [],
  loading = false,
  unavailable = false,
  contextText = '',
  vars = {},
  onPick,
  onManage,
  onClose,
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')

  const ranked = useMemo(() => {
    const q = search.trim().toLowerCase()
    return scripts
      .filter((s) => s.is_active !== false)
      .filter((s) => !category || s.category === category)
      .filter((s) => {
        if (!q) return true
        return (
          s.title?.toLowerCase().includes(q) ||
          s.body?.toLowerCase().includes(q) ||
          (s.trigger_keywords || []).some((k) => String(k).toLowerCase().includes(q))
        )
      })
      .map((s) => ({ ...s, score: matchScriptScore(s, contextText) }))
      .sort((a, b) => b.score - a.score || (a.sort_order || 0) - (b.sort_order || 0))
  }, [scripts, search, category, contextText])

  if (!open) return null

  const suggestedCount = ranked.filter((s) => s.score >= 2).length

  return (
    <div className="animate-slide-up mb-2 overflow-hidden rounded-2xl border border-admin/25 bg-white shadow-pop">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-ink-100 bg-gradient-to-r from-admin-softer to-white px-3.5 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-admin text-white shadow-pop">
          <Zap className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-display text-sm font-bold text-ink-900">
            Script library
            {suggestedCount > 0 && (
              <Badge color="green" className="!gap-1 !px-1.5 !py-0 !text-[9px]">
                <Sparkles className="h-2.5 w-2.5" /> {suggestedCount} match{ suggestedCount > 1 ? 'es' : '' }
              </Badge>
            )}
          </p>
          <p className="text-[10px] text-ink-400">
            {unavailable
              ? 'Run the migration to enable scripts'
              : `${ranked.length} template${ranked.length === 1 ? '' : 's'} · variables fill automatically`}
          </p>
        </div>
        <button
          type="button"
          onClick={onManage}
          className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold text-admin transition hover:bg-admin-softer"
          title="Create, edit or deactivate scripts"
        >
          <Settings2 className="h-3.5 w-3.5" /> Manage
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
          aria-label="Close script library"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-ink-100 px-3 py-2">
        <div className="w-full sm:w-56">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search scripts…"
            leftIcon={Search}
            className="!h-8 !text-xs"
          />
        </div>
        <div className="flex max-w-full flex-wrap gap-1">
          <CategoryChip active={!category} onClick={() => setCategory('')} label="All" />
          {[...new Set(scripts.map((s) => s.category).filter(Boolean))].map((c) => (
            <CategoryChip key={c} active={category === c} onClick={() => setCategory(category === c ? '' : c)} label={c} />
          ))}
        </div>
      </div>

      {/* List */}
      <div className="max-h-[300px] overflow-y-auto">
        {unavailable ? (
          <div className="p-4">
            <EmptyState
              icon={BookOpen}
              title="Script library is not set up yet"
              description="Run database/support_chat_power_pack.sql in Supabase, then reopen this panel."
              className="py-6"
            />
          </div>
        ) : loading ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : ranked.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={BookOpen}
              title={search || category ? 'No scripts match' : 'No scripts yet'}
              description={
                search || category
                  ? 'Try another search or category.'
                  : 'Create your first script from the Manage button.'
              }
              className="py-6"
            />
          </div>
        ) : (
          <ul className="divide-y divide-ink-50">
            {ranked.map((s, i) => (
              <li key={s.id} style={{ animationDelay: `${Math.min(i * 35, 220)}ms` }} className="animate-fade-in">
                <button
                  type="button"
                  onClick={() => onPick(s)}
                  className="group flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-admin-softer/60"
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 transition-transform group-hover:scale-105',
                      SCRIPT_ICON_CLASS[s.icon] || SCRIPT_ICON_CLASS.message
                    )}
                  >
                    <Zap className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-ink-800 group-hover:text-admin-dark">{s.title}</span>
                      {s.score >= 2 && i < 3 && (
                        <Badge color="green" className="!gap-1 !px-1.5 !py-0 !text-[9px]">
                          <Sparkles className="h-2.5 w-2.5" /> Suggested
                        </Badge>
                      )}
                      {s.usage_count > 0 && (
                        <span className="text-[9px] font-semibold text-ink-300">used ×{s.usage_count}</span>
                      )}
                    </span>
                    <span className="mt-0.5 line-clamp-2 block whitespace-pre-wrap text-[11px] leading-relaxed text-ink-400">
                      {fillScriptVars(s.body, vars) || s.body}
                    </span>
                    {/\{\w+\}/.test(fillScriptVars(s.body, vars)) && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-600 ring-1 ring-amber-200">
                        <Wand2 className="h-2.5 w-2.5" /> some details still need typing
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 shrink-0">
                    <Badge color="indigo" className="!text-[9px]">{s.category}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-ink-100 bg-ink-50/60 px-3.5 py-2">
        <p className="text-[10px] text-ink-400">
          Previews show the real customer, order and amount for THIS conversation — nothing to retype.
        </p>
        <Button size="xs" variant="ghost" onClick={onManage}>
          <Settings2 className="h-3.5 w-3.5" /> Manage scripts
        </Button>
      </div>
    </div>
  )
}

function CategoryChip({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full px-2.5 py-1 text-[10px] font-bold transition-all',
        active ? 'bg-admin text-white shadow-pop' : 'bg-ink-100 text-ink-500 hover:bg-admin-softer hover:text-admin'
      )}
    >
      {label}
    </button>
  )
}
