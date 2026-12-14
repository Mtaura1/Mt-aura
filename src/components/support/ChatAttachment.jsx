import { useEffect, useState } from 'react'
import {
  FileArchive, FileSpreadsheet, FileText, File as FileIcon, Image as ImageIcon, Loader2, X,
} from 'lucide-react'
import { cn, fileSizeLabel } from '../../utils/format'

/** Guess an attachment kind from its URL (message rows) or a File (pending). */
export function attachmentKind(source) {
  const url = typeof source === 'string' ? source : `${source?.name || ''}`
  const ext = (url.split('?')[0].split('#')[0].split('.').pop() || '').toLowerCase()
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  if (['doc', 'docx', 'rtf'].includes(ext)) return 'doc'
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'sheet'
  if (['zip', 'rar', '7z'].includes(ext)) return 'archive'
  if (['txt', 'log'].includes(ext)) return 'text'
  if (typeof source === 'object' && source?.type?.startsWith('image/')) return 'image'
  if (typeof source === 'object' && source?.type === 'application/pdf') return 'pdf'
  return 'file'
}

const KIND_META = {
  pdf: { Icon: FileText, tint: 'bg-red-50 text-red-600 ring-red-200', label: 'PDF document' },
  doc: { Icon: FileText, tint: 'bg-blue-50 text-blue-600 ring-blue-200', label: 'Word document' },
  sheet: { Icon: FileSpreadsheet, tint: 'bg-emerald-50 text-emerald-600 ring-emerald-200', label: 'Spreadsheet' },
  archive: { Icon: FileArchive, tint: 'bg-amber-50 text-amber-600 ring-amber-200', label: 'Archive' },
  text: { Icon: FileText, tint: 'bg-ink-100 text-ink-600 ring-ink-200', label: 'Text file' },
  image: { Icon: ImageIcon, tint: 'bg-violet-50 text-violet-600 ring-violet-200', label: 'Image' },
  file: { Icon: FileIcon, tint: 'bg-ink-100 text-ink-600 ring-ink-200', label: 'File' },
}

/** Pull a friendly filename back out of a storage URL (`<ts>-<rand>-<name>`). */
export function attachmentName(url) {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'attachment')
    return last.replace(/^\d{10,}-[a-z0-9]{2,10}-/i, '') || 'attachment'
  } catch {
    return 'attachment'
  }
}

/** Full-screen zoom view for image attachments. */
export function AttachmentLightbox({ url, alt = 'Attachment', onClose }) {
  useEffect(() => {
    const handler = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  if (!url) return null
  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 sm:p-10"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm animate-fade-in" />
      <div className="animate-pop-in relative z-10 max-h-full" onClick={(e) => e.stopPropagation()}>
        <img
          src={url}
          alt={alt}
          className="max-h-[82vh] max-w-full rounded-xl border border-white/20 object-contain shadow-pop"
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="max-w-[70vw] truncate text-xs font-semibold text-white/80">{attachmentName(url)}</p>
          <div className="flex items-center gap-2">
            <a
              href={url}
              download
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/25"
            >
              Open original
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/15 p-1.5 text-white transition hover:bg-white/25"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Renders a message attachment of ANY supported kind:
 * images become clickable zoomable thumbnails, everything else becomes a
 * tidy file card with a coloured type badge and an open/download action.
 */
export function ChatAttachment({ url, mine = false }) {
  const [zoom, setZoom] = useState(false)
  if (!url) return null
  const kind = attachmentKind(url)

  if (kind === 'image') {
    return (
      <>
        <button
          type="button"
          onClick={() => setZoom(true)}
          className="group relative mt-1 block overflow-hidden rounded-xl border border-ink-200/60 transition-transform hover:scale-[1.015]"
          aria-label="Zoom image attachment"
        >
          <img src={url} alt="Attachment" className="max-h-52 w-auto max-w-full object-cover" loading="lazy" />
          <span className="absolute inset-0 bg-ink-950/0 transition-colors group-hover:bg-ink-950/10" />
        </button>
        {zoom && <AttachmentLightbox url={url} onClose={() => setZoom(false)} />}
      </>
    )
  }

  const { Icon, tint, label } = KIND_META[kind] || KIND_META.file
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={cn(
        'mt-1 flex max-w-[240px] items-center gap-2.5 rounded-xl border p-2.5 transition-all hover:-translate-y-0.5 hover:shadow-soft',
        mine ? 'border-admin/30 bg-white/70' : 'border-ink-200 bg-white'
      )}
      title={`Open ${label}`}
    >
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1', tint)}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold text-ink-800">{attachmentName(url)}</span>
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</span>
      </span>
      <span className="shrink-0 rounded-lg bg-ink-100 px-2 py-1 text-[10px] font-bold text-ink-600">Open</span>
    </a>
  )
}

/** Pending (not-yet-sent) attachment chip with type icon, size and spinner. */
export function PendingAttachmentChip({ file, uploading = false, onRemove }) {
  if (!file) return null
  const kind = attachmentKind(file)
  const { Icon, tint } = KIND_META[kind] || KIND_META.file
  return (
    <div className="animate-slide-down mb-2 flex items-center gap-2.5 rounded-xl border border-ink-200 bg-white px-3 py-2 shadow-soft">
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1', tint)}>
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-bold text-ink-700">{file.name}</span>
        <span className="text-[10px] text-ink-400">{fileSizeLabel(file.size)}</span>
      </span>
      {uploading ? (
        <span className="flex items-center gap-1.5 text-[10px] font-bold text-admin">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…
        </span>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        className="rounded-md p-1 text-ink-400 transition hover:bg-red-50 hover:text-red-500"
        aria-label="Remove attachment"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

/** Three bouncing dots shown while a reply is being prepared. */
export function TypingDots({ mine = true }) {
  return (
    <div className={cn('flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'flex items-center gap-1 rounded-2xl px-4 py-3 shadow-soft',
          mine ? 'rounded-br-sm bg-admin-softer ring-1 ring-admin/25' : 'rounded-bl-sm bg-white'
        )}
        aria-label="Sending"
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="animate-typing h-1.5 w-1.5 rounded-full bg-admin/70"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </div>
    </div>
  )
}
