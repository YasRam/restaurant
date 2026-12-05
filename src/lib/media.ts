import { supabase } from './supabase'

/** shrink a photo in the browser and upload it as webp; returns the storage path */
export async function uploadImage(file: File, folder: 'dishes' | 'staff', maxSide = 1000): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/webp', 0.85))
  const path = `${folder}/${crypto.randomUUID()}.webp`
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: 'image/webp', upsert: false })
  if (error) throw error
  return path
}
