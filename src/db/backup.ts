import JSZip from 'jszip';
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

export const BACKUP_FORMAT_VERSION = 2;

export interface BackupPageManifest {
  id: string;
  docId: string;
  order: number;
  quad: Quad;
  filter: FilterType;
  rotation: Rotation;
  adjustments?: PageAdjustments;
  width: number;
  height: number;
  annotations: AnnotationItem[];
  createdAt: number;
  originalPath: string;
  processedPath: string;
  thumbPath: string;
}

export interface BackupDocManifest {
  id: string;
  title: string;
  mode: DocumentMode;
  tags?: string[];
  pageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface BackupManifest {
  app: 'HanScanner';
  version: number;
  exportedAt: number;
  settings: AppSettings;
  documents: BackupDocManifest[];
  pages: BackupPageManifest[];
  signatures: SignatureRecord[];
}

export interface BackupDataset {
  documents: DocumentRecord[];
  pages: PageRecord[];
  signatures: SignatureRecord[];
  settings: AppSettings;
}

export async function buildBackupZip(dataset: BackupDataset): Promise<JSZip> {
  const zip = new JSZip();
  const filesFolder = zip.folder('files');
  if (!filesFolder) throw new Error('Không thể tạo thư mục sao lưu');

  const pageManifests: BackupPageManifest[] = [];
  for (const page of dataset.pages) {
    const originalPath = `files/${page.id}_orig.jpg`;
    const processedPath = `files/${page.id}_proc.jpg`;
    const thumbPath = `files/${page.id}_thumb.jpg`;

    zip.file(originalPath, page.originalBlob);
    zip.file(processedPath, page.processedBlob);
    zip.file(thumbPath, page.thumbBlob);

    pageManifests.push({
      id: page.id,
      docId: page.docId,
      order: page.order,
      quad: page.quad,
      filter: page.filter,
      rotation: page.rotation,
      adjustments: page.adjustments,
      width: page.width,
      height: page.height,
      annotations: page.annotations ?? [],
      createdAt: page.createdAt,
      originalPath,
      processedPath,
      thumbPath,
    });
  }

  const manifest: BackupManifest = {
    app: 'HanScanner',
    version: BACKUP_FORMAT_VERSION,
    exportedAt: Date.now(),
    settings: dataset.settings,
    documents: dataset.documents.map((d) => ({
      id: d.id,
      title: d.title,
      mode: d.mode,
      tags: Array.isArray(d.tags) ? d.tags : [],
      pageCount: d.pageCount,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    })),
    pages: pageManifests,
    signatures: dataset.signatures,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  return zip;
}

export async function exportBackupZipBlob(): Promise<{ blob: Blob; filename: string }> {
  const [documents, pages, signatures, settingEntry] = await Promise.all([
    db.documents.toArray(),
    db.pages.toArray(),
    db.signatures.toArray(),
    db.settings.get('app'),
  ]);

  const zip = await buildBackupZip({
    documents,
    pages,
    signatures,
    settings: settingEntry ? { ...DEFAULT_SETTINGS, ...settingEntry.value } : { ...DEFAULT_SETTINGS },
  });

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 5 } });
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return { blob, filename: `HanScanner-Backup-${stamp}.zip` };
}

export interface ParsedBackup {
  manifest: BackupManifest;
  pageBlobs: Map<string, { originalBlob: Blob; processedBlob: Blob; thumbBlob: Blob }>;
}

export async function parseBackupZip(input: Blob | ArrayBuffer | Uint8Array): Promise<ParsedBackup> {
  const zip = await JSZip.loadAsync(input);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('File sao lưu không hợp lệ (thiếu manifest.json)');
  }

  const rawText = await manifestFile.async('string');
  const manifest = JSON.parse(rawText) as BackupManifest;
  if (manifest.app !== 'HanScanner' || !Array.isArray(manifest.documents) || !Array.isArray(manifest.pages)) {
    throw new Error('Định dạng file sao lưu HanScanner không hợp lệ');
  }
  if (typeof manifest.version !== 'number' || manifest.version > BACKUP_FORMAT_VERSION) {
    throw new Error('Phiên bản file sao lưu mới hơn ứng dụng hiện tại');
  }

  const pageBlobs = new Map<string, { originalBlob: Blob; processedBlob: Blob; thumbBlob: Blob }>();
  for (const pm of manifest.pages) {
    const origEntry = zip.file(pm.originalPath);
    const procEntry = zip.file(pm.processedPath);
    const thumbEntry = zip.file(pm.thumbPath);
    if (!origEntry || !procEntry || !thumbEntry) {
      throw new Error(`Thiếu tệp ảnh của trang ${pm.id} trong bản sao lưu`);
    }
    const [origBuf, procBuf, thumbBuf] = await Promise.all([
      origEntry.async('arraybuffer'),
      procEntry.async('arraybuffer'),
      thumbEntry.async('arraybuffer'),
    ]);
    pageBlobs.set(pm.id, {
      originalBlob: new Blob([origBuf], { type: 'image/jpeg' }),
      processedBlob: new Blob([procBuf], { type: 'image/jpeg' }),
      thumbBlob: new Blob([thumbBuf], { type: 'image/jpeg' }),
    });
  }

  return { manifest, pageBlobs };
}

export interface ImportSummary {
  docsImported: number;
  pagesImported: number;
  signaturesImported: number;
}

export async function importBackupZip(file: Blob): Promise<ImportSummary> {
  const { manifest, pageBlobs } = await parseBackupZip(file);

  const existingDocIds = new Set((await db.documents.toCollection().primaryKeys()) as string[]);
  const existingSigIds = new Set((await db.signatures.toCollection().primaryKeys()) as string[]);

  const docIdMap = new Map<string, string>();
  const newDocs: DocumentRecord[] = [];
  const newPages: PageRecord[] = [];
  const newSigs: SignatureRecord[] = [];

  for (const d of manifest.documents) {
    const targetId = existingDocIds.has(d.id) ? createId('doc') : d.id;
    docIdMap.set(d.id, targetId);
    const docPages = manifest.pages
      .filter((p) => p.docId === d.id)
      .sort((a, b) => a.order - b.order);

    let firstThumb: Blob | undefined;
    docPages.forEach((pm, idx) => {
      const blobs = pageBlobs.get(pm.id);
      if (!blobs) return;
      if (idx === 0) firstThumb = blobs.thumbBlob;
      newPages.push({
        id: existingDocIds.has(d.id) ? createId('pg') : pm.id,
        docId: targetId,
        order: idx,
        originalBlob: blobs.originalBlob,
        processedBlob: blobs.processedBlob,
        thumbBlob: blobs.thumbBlob,
        quad: pm.quad,
        filter: pm.filter,
        rotation: pm.rotation,
        adjustments: pm.adjustments,
        width: pm.width,
        height: pm.height,
        annotations: pm.annotations ?? [],
        createdAt: pm.createdAt,
      });
    });

    newDocs.push({
      id: targetId,
      title: existingDocIds.has(d.id) ? `${d.title} (Khôi phục)` : d.title,
      mode: d.mode,
      tags: Array.isArray(d.tags) ? d.tags : [],
      pageCount: docPages.length,
      coverThumb: firstThumb,
      createdAt: d.createdAt,
      updatedAt: Date.now(),
    });
  }

  for (const sig of manifest.signatures ?? []) {
    if (!existingSigIds.has(sig.id)) {
      newSigs.push(sig);
    }
  }

  await db.transaction('rw', db.documents, db.pages, db.signatures, async () => {
    if (newDocs.length > 0) await db.documents.bulkPut(newDocs);
    if (newPages.length > 0) await db.pages.bulkPut(newPages);
    if (newSigs.length > 0) await db.signatures.bulkPut(newSigs);
  });

  return {
    docsImported: newDocs.length,
    pagesImported: newPages.length,
    signaturesImported: newSigs.length,
  };
}
