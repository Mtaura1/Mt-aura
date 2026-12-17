import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Link2, Eraser } from 'lucide-react'
import { cn } from '../../utils/format'

/**
 * Rich text editor for the Email Center composer — a contenteditable surface
 * with a formatting toolbar (Ctrl+B / Ctrl+I / Ctrl+U, lists, links). Formatted
 * text pasted from Gmail / Word / Google Docs keeps its formatting; the pasted
 * markup is sanitized first so nothing dangerous or broken can enter the email.
 *
 * The value is HTML. On send the composed HTML goes out as the real email body
 * (and a plain-text version is derived for text-only clients).
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
  'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'table', 'thead',
  'tbody', 'tr', 'td', 'th', 'img', 'font', 'sub', 'sup', 'hr', 'pre', 'code',
])

const DROP_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'base', 'input', 'button', 'video', 'audio'])

/** Strip scripts, event handlers, classes and unsafe URLs — keep formatting. */
export function sanitizeEmailHtml(html) {
  let doc
  try {
    doc = new DOMParser().parseFromString(String(html || ''), 'text/html')
  } catch {
    return ''
  }
  const walk = (node) => {
    let i = 0
    while (i < node.children.length) {
      const child = node.children[i]
      const tag = child.tagName.toLowerCase()
      if (DROP_TAGS.has(tag) || !ALLOWED_TAGS.has(tag)) {
        // Unwrap — keep the text/children, drop the element itself.
        child.replaceWith(...child.childNodes)
        continue // re-examine the same position
      }
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase()
        if (name === 'href' || name === 'src') {
          const v = String(attr.value || '').trim().toLowerCase()
          if (v.startsWith('javascript:') || (name === 'href' && v.startsWith('data:'))) {
            child.removeAttribute(attr.name)
          }
        } else if (name === 'style' || name === 'class' || name.startsWith('on') || name === 'id') {
          child.removeAttribute(attr.name)
        }
      }
      walk(child)
      i += 1
    }
  }
  walk(doc.body)
  return doc.body.innerHTML
}

/** HTML → readable plain text (used as the text fallback of the email). */
export function htmlToText(html) {
  let doc
  try {
    doc = new DOMParser().parseFromString(String(html || ''), 'text/html')
  } catch {
    return String(html || '')
  }
  doc.querySelectorAll('script,style').forEach((n) => n.remove())
  doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'))
  doc.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,blockquote,pre').forEach((n) => n.append('\n'))
  return String(doc.body.textContent || '')
    .replace(/[\u00a0]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const TOOLS = [
  { cmd: 'bold', icon: Bold, title: 'Bold (Ctrl+B)' },
  { cmd: 'italic', icon: Italic, title: 'Italic (Ctrl+I)' },
  { cmd: 'underline', icon: Underline, title: 'Underline (Ctrl+U)' },
  { cmd: 'strikeThrough', icon: Strikethrough, title: 'Strikethrough' },
  { cmd: 'insertUnorderedList', icon: List, title: 'Bullet list' },
  { cmd: 'insertOrderedList', icon: ListOrdered, title: 'Numbered list' },
]

const RichTextEditor = forwardRef(function RichTextEditor(
  { value, onChange, placeholder = '', minHeight = 260, className },
  ref
) {
  const innerRef = useRef(null)
  const lastHtml = useRef('')
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const emit = () => {
    const el = innerRef.current
    if (!el) return
    lastHtml.current = el.innerHTML
    onChangeRef.current(el.innerHTML)
  }

  const run = (cmd, arg) => {
    innerRef.current?.focus()
    try {
      document.execCommand('styleWithCSS', false, false)
    } catch {
      /* older browsers — fine */
    }
    document.execCommand(cmd, false, arg)
    emit()
  }

  // Sync external value changes (template loaded, Clear pressed) into the
  // editor — but never stomp the DOM while the user is typing, or the caret
  // would jump to the start on every keystroke.
  useEffect(() => {
    const el = innerRef.current
    if (!el) return
    if (value !== lastHtml.current && el.innerHTML !== value) {
      el.innerHTML = value || ''
    }
    lastHtml.current = value
  }, [value])

  useImperativeHandle(ref, () => ({
    focus: () => innerRef.current?.focus(),
    /** Insert a {token} at the caret position. */
    insertToken: (token) => {
      const el = innerRef.current
      if (!el) return
      el.focus()
      const ok = document.execCommand('insertText', false, token)
      if (!ok) el.append(token)
      emit()
    },
  }))

  const handleKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    if (key === 'b' || key === 'i' || key === 'u') {
      e.preventDefault()
      run({ b: 'bold', i: 'italic', u: 'underline' }[key])
    }
  }

  const handlePaste = (e) => {
    const html = e.clipboardData?.getData('text/html')
    if (!html) return // plain-text paste — let the browser handle it
    e.preventDefault()
    run('insertHTML', sanitizeEmailHtml(html))
  }

  return (
    <div
      className={cn(
        'rich-editor overflow-hidden rounded-xl border border-ink-200 bg-white focus-within:border-admin focus-within:ring-2 focus-within:ring-admin/10',
        className
      )}
    >
      <style>{`
        .rich-editor [contenteditable]:empty:before {
          content: attr(data-placeholder);
          color: #a3a9b5;
          pointer-events: none;
        }
        .rich-editor [contenteditable] p { margin: 0 0 8px; }
        .rich-editor [contenteditable] ul,
        .rich-editor [contenteditable] ol { margin: 0 0 8px 22px; list-style: revert; }
        .rich-editor [contenteditable] a { color: #f97316; }
        .rich-editor [contenteditable] img { max-width: 100%; border-radius: 8px; }
        .rich-editor [contenteditable] table { border-collapse: collapse; }
        .rich-editor [contenteditable] td,
        .rich-editor [contenteditable] th { border: 1px solid #d6d9e0; padding: 4px 8px; }
      `}</style>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-ink-100 bg-ink-50/70 px-2 py-1.5">
        {TOOLS.map(({ cmd, icon: Icon, title }, idx) => (
          <span key={cmd} className="flex items-center">
            {(idx === 4) && <span className="mx-1 h-4 w-px bg-ink-200" />}
            <button
              type="button"
              title={title}
              onMouseDown={(e) => {
                e.preventDefault() // keep the caret / selection in the editor
                run(cmd)
              }}
              className="rounded-lg p-1.5 text-ink-600 hover:bg-white hover:text-ink-900 hover:shadow-sm"
            >
              <Icon className="h-4 w-4" />
            </button>
          </span>
        ))}
        <span className="mx-1 h-4 w-px bg-ink-200" />
        <button
          type="button"
          title="Insert link"
          onMouseDown={(e) => {
            e.preventDefault()
            const url = window.prompt('Link URL', 'https://')
            if (url) run('createLink', url.trim())
          }}
          className="rounded-lg p-1.5 text-ink-600 hover:bg-white hover:text-ink-900 hover:shadow-sm"
        >
          <Link2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Clear formatting"
          onMouseDown={(e) => {
            e.preventDefault()
            run('removeFormat')
          }}
          className="rounded-lg p-1.5 text-ink-600 hover:bg-white hover:text-ink-900 hover:shadow-sm"
        >
          <Eraser className="h-4 w-4" />
        </button>
        <span className="ml-auto pr-1 text-[10px] font-semibold uppercase tracking-wider text-ink-300">
          Formatted email
        </span>
      </div>
      <div
        ref={innerRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        onInput={emit}
        onBlur={emit}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        style={{ minHeight }}
        className="max-h-[460px] overflow-y-auto px-4 py-3 text-sm leading-relaxed text-ink-800 focus:outline-none"
      />
    </div>
  )
})

export default RichTextEditor
