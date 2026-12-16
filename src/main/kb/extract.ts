/**
 * Document validation and text extraction (PDF, DOCX, TXT). Files are checked by
 * extension, size and magic bytes before parsing; nothing is executed.
 */
import { createHash } from 'node:crypto'

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024

export type SupportedType = 'pdf' | 'docx' | 'txt'

export class DocumentError extends Error {}

export function detectType(fileName: string, bytes: Uint8Array): SupportedType {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  const head = Buffer.from(bytes.subarray(0, 8))
  if (bytes.byteLength === 0) throw new DocumentError('The file is empty.')
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new DocumentError('The file is larger than 15 MB.')
  if (ext === 'pdf') {
    if (!head.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new DocumentError('This does not look like a valid PDF file.')
    return 'pdf'
  }
  if (ext === 'docx') {
    if (!(head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04)) {
      throw new DocumentError('This does not look like a valid DOCX file.')
    }
    return 'docx'
  }
  if (ext === 'txt' || ext === 'md') {
    const sample = Buffer.from(bytes.subarray(0, 4096))
    if (sample.includes(0)) throw new DocumentError('This text file contains binary data.')
    return 'txt'
  }
  if (ext === 'doc') throw new DocumentError('Old .doc files are not supported. Save it as .docx or PDF.')
  throw new DocumentError('Unsupported file type. Use PDF, DOCX or TXT.')
}

export const MIME: Record<SupportedType, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain'
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Normalise whitespace while keeping line structure (headings matter for parsing). */
export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t ]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function extractText(fileName: string, bytes: Uint8Array): Promise<{ type: SupportedType; text: string }> {
  const type = detectType(fileName, bytes)
  let text = ''
  try {
    if (type === 'pdf') {
      const { extractText: pdfText, getDocumentProxy } = await import('unpdf')
      const pdf = await getDocumentProxy(new Uint8Array(bytes))
      const r = await pdfText(pdf, { mergePages: false })
      text = (Array.isArray(r.text) ? r.text : [r.text]).join('\n\n')
    } else if (type === 'docx') {
      const mammoth = await import('mammoth')
      const r = await mammoth.extractRawText({ buffer: Buffer.from(bytes) })
      text = r.value
    } else {
      text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    }
  } catch (e) {
    throw new DocumentError(`Could not read the document: ${(e as Error).message}`)
  }
  text = cleanText(text)
  if (text.length < 20) {
    throw new DocumentError('No readable text was found. If this is a scanned PDF, export it with text (OCR) first.')
  }
  return { type, text: text.slice(0, 200_000) }
}
