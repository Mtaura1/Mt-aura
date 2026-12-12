import { useRef, useState } from 'react'
import { ImagePlus, Loader2, Trash2, UploadCloud } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Button } from './Button'
import { cn } from '../../utils/format'

/**
 * Uploads files into a Supabase Storage bucket and hands back public URLs.
 *
 *  <ImageUploader
 *    bucket="product-images"        // any public bucket
 *    folder={productSlug || 'new'}  // subfolder inside the bucket
 *    value={images}                 // string[]
 *    onChange={setImages}
 *    max={6}
 *    label="Product images"
 *  />
 *
 * Uploads run as the signed-in user, so the bucket policies shipped in
 * database/schema.sql govern who may write (staff for catalog buckets,
 * own folder for avatars / chat / return images).
 */
export default function ImageUploader({
  bucket = 'product-images',
  folder = 'misc',
  value = [],
  onChange,
  max = 6,
  label,
  hint,
  className,
}) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)

  const list = Array.isArray(value) ? value.filter(Boolean) : []

  const upload = async (files) => {
    const picked = Array.from(files || []).slice(0, max - list.length)
    if (picked.length === 0) return
    setUploading(true)
    setError(null)
    const uploaded = []
    try {
      for (const file of picked) {
        if (!file.type.startsWith('image/')) {
          throw new Error(`"${file.name}" is not an image file.`)
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error(`"${file.name}" is larger than 5 MB.`)
        }
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const { error: upErr } = await supabase.storage
          .from(bucket)
          .upload(path, file, { cacheControl: '3600', upsert: false })
        if (upErr) throw upErr
        const { data } = supabase.storage.from(bucket).getPublicUrl(path)
        if (!data?.publicUrl) throw new Error('Upload succeeded but the public URL could not be created.')
        uploaded.push(data.publicUrl)
      }
      onChange?.([...list, ...uploaded].slice(0, max))
    } catch (err) {
      setError(
        err?.message?.includes('row-level security')
          ? 'Upload blocked — your role cannot write to this bucket.'
          : err?.message || 'Upload failed. Please try again.'
      )
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const remove = (url) => onChange?.(list.filter((u) => u !== url))

  return (
    <div className={className}>
      {label && <p className="mb-1.5 text-sm font-semibold text-ink-700">{label}</p>}
      {hint && <p className="mb-2 text-xs text-ink-400">{hint}</p>}

      <div className="flex flex-wrap gap-3">
        {list.map((url) => (
          <div key={url} className="group relative">
            <img
              src={url}
              alt=""
              className="h-20 w-20 rounded-xl border border-ink-200 object-cover"
              onError={(e) => { e.currentTarget.style.opacity = '0.35' }}
            />
            <button
              type="button"
              onClick={() => remove(url)}
              className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-1 text-red-500 shadow ring-1 ring-ink-200 transition hover:bg-red-500 hover:text-white"
              aria-label="Remove image"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}

        {list.length < max && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className={cn(
              'flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-200 text-ink-400 transition hover:border-primary-400 hover:text-primary-500',
              uploading && 'opacity-60'
            )}
          >
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            <span className="text-[10px] font-semibold">{uploading ? 'Uploading…' : 'Upload'}</span>
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => upload(e.target.files)}
      />

      {error && (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium text-red-600">
          <UploadCloud className="h-3.5 w-3.5" /> {error}
        </p>
      )}
      <p className="mt-1.5 text-[11px] text-ink-400">
        Files go to the <span className="font-semibold text-ink-500">{bucket}</span> bucket in Supabase Storage.
      </p>
    </div>
  )
}
