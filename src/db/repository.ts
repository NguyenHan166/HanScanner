import { createThumbnailBlob, decodeImageToCanvas, releaseCanvas } from '../engine/processor';
import { renderPageWithAnnotations } from '../engine/renderAnnotations';
import type {
  AnnotationItem,
  DocumentMode,
  FilterType,
  PageAdjustments,
  Quad,
  Rotation,
} from '../engine/types';
import { createId } from '../utils/format';
import {
  DEFAULT_SETTINGS,
  db,
  type AppSettings,
  type DocumentRecord,
  type PageRecord,
  type SignatureRecord,
} from './schema';

export interface NewPagePayload {
  originalBlob: Blob;
  processedBlob: Blob;
  thumbBlob: Blob;
  quad: Quad;
  filter: FilterType;
  rotation: Rotation;
  adjustments?: PageAdjustments;
  width: number;
  height: number;
  annotations?: AnnotationItem[];
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const docs = await db.documents.orderBy('updatedAt').reverse().toArray();
  return docs.map((d) => ({ ...d, tags: Array.isArray(d.tags) ? d.tags : [] }));
}

export async function getDocumentWithPages(
  docId: string
): Promise<{ doc: DocumentRecord; pages: PageRecord[] } | null> {
  const doc = await db.documents.get(docId);
  if (!doc) return null;
  const pages = await db.pages.where('docId').equals(docId).sortBy('order');
  return { doc: { ...doc, tags: Array.isArray(doc.tags) ? doc.tags : [] }, pages };
}

export async function createDocument(
  title: string,
  mode: DocumentMode,
  initialPages: NewPagePayload[],
  tags: string[] = []
): Promise<{ doc: DocumentRecord; pages: PageRecord[] }> {
  const now = Date.now();
  const docId = createId('doc');
  const pageRecords: PageRecord[] = initialPages.map((p, idx) => ({
    id: createId('pg'),
    docId,
    order: idx,
    originalBlob: p.originalBlob,
    processedBlob: p.processedBlob,
    thumbBlob: p.thumbBlob,
    quad: p.quad,
    filter: p.filter,
    rotation: p.rotation,
    adjustments: p.adjustments,
    width: p.width,
    height: p.height,
    annotations: p.annotations ?? [],
    createdAt: now + idx,
  }));

  const cleanTags = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));

  const doc: DocumentRecord = {
    id: docId,
    title: title.trim() || 'Tài liệu mới',
    mode,
    tags: cleanTags,
    pageCount: pageRecords.length,
    coverThumb: pageRecords[0]?.thumbBlob,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', db.documents, db.pages, async () => {
    await db.documents.add(doc);
    if (pageRecords.length > 0) {
      await db.pages.bulkAdd(pageRecords);
    }
  });

  return { doc, pages: pageRecords };
}

export async function addPagesToDocument(
  docId: string,
  newPages: NewPagePayload[]
): Promise<PageRecord[]> {
  if (newPages.length === 0) return [];
  const now = Date.now();

  return db.transaction('rw', db.documents, db.pages, async () => {
    const existing = await db.pages.where('docId').equals(docId).sortBy('order');
    const startOrder = existing.length > 0 ? existing[existing.length - 1].order + 1 : 0;

    const records: PageRecord[] = newPages.map((p, idx) => ({
      id: createId('pg'),
      docId,
      order: startOrder + idx,
      originalBlob: p.originalBlob,
      processedBlob: p.processedBlob,
      thumbBlob: p.thumbBlob,
      quad: p.quad,
      filter: p.filter,
      rotation: p.rotation,
      adjustments: p.adjustments,
      width: p.width,
      height: p.height,
      annotations: p.annotations ?? [],
      createdAt: now + idx,
    }));

    await db.pages.bulkAdd(records);
    const total = existing.length + records.length;
    await db.documents.update(docId, {
      pageCount: total,
      updatedAt: now,
      coverThumb: existing[0]?.thumbBlob ?? records[0]?.thumbBlob,
    });

    return records;
  });
}

export async function renameDocument(docId: string, title: string): Promise<void> {
  const clean = title.trim();
  if (!clean) return;
  await db.documents.update(docId, { title: clean, updatedAt: Date.now() });
}

export async function updateDocumentTags(docId: string, tags: string[]): Promise<string[]> {
  const clean = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean))).slice(0, 8);
  await db.documents.update(docId, { tags: clean, updatedAt: Date.now() });
  return clean;
}

export async function deleteDocument(docId: string): Promise<void> {
  await db.transaction('rw', db.documents, db.pages, async () => {
    await db.pages.where('docId').equals(docId).delete();
    await db.documents.delete(docId);
  });
}

export async function updatePage(
  pageId: string,
  patch: Partial<Omit<PageRecord, 'id' | 'docId' | 'createdAt'>>
): Promise<void> {
  const page = await db.pages.get(pageId);
  if (!page) return;
  await db.transaction('rw', db.documents, db.pages, async () => {
    await db.pages.update(pageId, patch);
    await refreshDocumentCover(page.docId);
  });
}

export async function updatePageAnnotations(
  pageId: string,
  annotations: AnnotationItem[]
): Promise<PageRecord | null> {
  const page = await db.pages.get(pageId);
  if (!page) return null;

  // Rebuild annotated thumbnail so Home & filmstrip reflect signatures/redactions
  let newThumb = page.thumbBlob;
  try {
    const rendered = await renderPageWithAnnotations(page.processedBlob, annotations, {
      maxDim: 480,
      quality: 0.78,
    });
    const decoded = await decodeImageToCanvas(rendered.blob, 420);
    try {
      newThumb = await createThumbnailBlob(decoded.canvas, 420);
    } finally {
      releaseCanvas(decoded.canvas);
    }
  } catch {
    newThumb = page.thumbBlob;
  }

  await db.transaction('rw', db.documents, db.pages, async () => {
    await db.pages.update(pageId, { annotations, thumbBlob: newThumb });
    await refreshDocumentCover(page.docId);
  });

  return (await db.pages.get(pageId)) ?? null;
}

export async function deletePage(docId: string, pageId: string): Promise<PageRecord[]> {
  return db.transaction('rw', db.documents, db.pages, async () => {
    await db.pages.delete(pageId);
    const remaining = await db.pages.where('docId').equals(docId).sortBy('order');
    await Promise.all(
      remaining.map((p, idx) =>
        p.order !== idx ? db.pages.update(p.id, { order: idx }) : Promise.resolve()
      )
    );
    const sorted = remaining.map((p, idx) => ({ ...p, order: idx }));
    await db.documents.update(docId, {
      pageCount: sorted.length,
      coverThumb: sorted[0]?.thumbBlob,
      updatedAt: Date.now(),
    });
    return sorted;
  });
}

export async function reorderPages(docId: string, orderedPageIds: string[]): Promise<void> {
  await db.transaction('rw', db.documents, db.pages, async () => {
    await Promise.all(
      orderedPageIds.map((id, idx) => db.pages.update(id, { order: idx }))
    );
    await refreshDocumentCover(docId);
  });
}

export async function refreshDocumentCover(docId: string): Promise<void> {
  const pages = await db.pages.where('docId').equals(docId).sortBy('order');
  await db.documents.update(docId, {
    pageCount: pages.length,
    coverThumb: pages[0]?.thumbBlob,
    updatedAt: Date.now(),
  });
}

// Signatures
export async function listSignatures(): Promise<SignatureRecord[]> {
  return db.signatures.orderBy('createdAt').reverse().toArray();
}

export async function saveSignature(
  name: string,
  dataUrl: string,
  aspectRatio: number
): Promise<SignatureRecord> {
  const rec: SignatureRecord = {
    id: createId('sig'),
    name: name.trim() || 'Chữ ký',
    dataUrl,
    aspectRatio: Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 0.4,
    createdAt: Date.now(),
  };
  await db.signatures.add(rec);
  return rec;
}

export async function deleteSignature(id: string): Promise<void> {
  await db.signatures.delete(id);
}

// Settings
export async function getSettings(): Promise<AppSettings> {
  const entry = await db.settings.get('app');
  if (!entry) return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...entry.value };
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current, ...partial };
  await db.settings.put({ key: 'app', value: next });
  return next;
}

export interface StorageStats {
  docCount: number;
  pageCount: number;
  signatureCount: number;
  usedBytes: number;
  quotaBytes: number;
}

export async function getStorageStats(): Promise<StorageStats> {
  const [docCount, pageCount, signatureCount] = await Promise.all([
    db.documents.count(),
    db.pages.count(),
    db.signatures.count(),
  ]);

  let usedBytes = 0;
  let quotaBytes = 0;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      usedBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    } catch {
      // Fallback below
    }
  }
  if (usedBytes === 0 && pageCount > 0) {
    const pages = await db.pages.toArray();
    usedBytes = pages.reduce(
      (sum, p) =>
        sum + (p.originalBlob?.size ?? 0) + (p.processedBlob?.size ?? 0) + (p.thumbBlob?.size ?? 0),
      0
    );
  }
  return { docCount, pageCount, signatureCount, usedBytes, quotaBytes };
}
