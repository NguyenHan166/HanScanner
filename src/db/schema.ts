import Dexie, { type Table } from 'dexie';
import type {
  AnnotationItem,
  DocumentMode,
  FilterType,
  PageAdjustments,
  Quad,
  Rotation,
} from '../engine/types';

export const PRESET_TAGS = [
  'Giấy tờ',
  'Hóa đơn',
  'Công việc',
  'Hợp đồng',
  'Cá nhân',
] as const;

export interface DocumentRecord {
  id: string;
  title: string;
  mode: DocumentMode;
  tags: string[];
  pageCount: number;
  coverThumb?: Blob;
  createdAt: number;
  updatedAt: number;
}

export interface PageRecord {
  id: string;
  docId: string;
  order: number;
  originalBlob: Blob;
  processedBlob: Blob;
  thumbBlob: Blob;
  quad: Quad;
  filter: FilterType;
  rotation: Rotation;
  adjustments?: PageAdjustments;
  width: number;
  height: number;
  annotations: AnnotationItem[];
  createdAt: number;
}

export interface SignatureRecord {
  id: string;
  name: string;
  dataUrl: string;
  aspectRatio: number;
  createdAt: number;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  defaultFilter: FilterType;
  autoDetect: boolean;
  defaultPdfSize: 'a4' | 'auto';
  defaultQuality: 'low' | 'medium' | 'high';
}

export interface SettingEntry {
  key: 'app';
  value: AppSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultFilter: 'magic',
  autoDetect: true,
  defaultPdfSize: 'a4',
  defaultQuality: 'medium',
};

export class HanScannerDB extends Dexie {
  documents!: Table<DocumentRecord, string>;
  pages!: Table<PageRecord, string>;
  signatures!: Table<SignatureRecord, string>;
  settings!: Table<SettingEntry, string>;

  constructor() {
    super('HanScannerDB');
    this.version(1).stores({
      documents: 'id, title, mode, createdAt, updatedAt',
      pages: 'id, docId, order, createdAt',
      signatures: 'id, name, createdAt',
      settings: 'key',
    });
    this.version(2)
      .stores({
        documents: 'id, title, mode, *tags, createdAt, updatedAt',
        pages: 'id, docId, order, createdAt',
        signatures: 'id, name, createdAt',
        settings: 'key',
      })
      .upgrade((tx) =>
        tx
          .table('documents')
          .toCollection()
          .modify((doc: Partial<DocumentRecord>) => {
            if (!Array.isArray(doc.tags)) {
              doc.tags = [];
            }
          })
      );
  }
}

export const db = new HanScannerDB();
