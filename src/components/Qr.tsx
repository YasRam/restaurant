import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export const tableLink = (code: string) => `${location.origin}/t/${code}`

export function Qr({ text, size = 128 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('')
  useEffect(() => { QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(setSvg) }, [text])
  return <div className="[&>svg]:w-full [&>svg]:h-full bg-white" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
}
