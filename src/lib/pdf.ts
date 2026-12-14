import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Item } from './analysis'

GlobalWorkerOptions.workerSrc = workerUrl

export async function readPdf(file: File, readPage: (items: Item[], page: number) => void, pageError: (page: number) => void) {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    const pdf = await task.promise
    for (let page = 1; page <= pdf.numPages; page++) {
      try {
        const content = await (await pdf.getPage(page)).getTextContent()
        readPage(content.items.filter((item): item is typeof item & Item => 'str' in item), page)
      } catch {
        pageError(page)
      }
    }
  } finally {
    await task.destroy()
  }
}
