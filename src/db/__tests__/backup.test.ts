import { describe, expect, it } from 'vitest';
import { buildBackupZip, parseBackupZip } from '../backup';
import { DEFAULT_SETTINGS } from '../schema';
import { DEFAULT_QUAD } from '../../engine/geometry';

describe('backup ZIP round-trip', () => {
  it('serializes and parses documents, pages, and signatures accurately', async () => {
    const fakeBlob = new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' });
    const zip = await buildBackupZip({
      documents: [
        {
          id: 'doc_1',
          title: 'Hóa đơn điện lực',
          mode: 'document',
          tags: ['Hóa đơn', 'Cá nhân'],
          pageCount: 1,
          createdAt: 1700000000000,
          updatedAt: 1700000001000,
        },
      ],
      pages: [
        {
          id: 'pg_1',
          docId: 'doc_1',
          order: 0,
          originalBlob: fakeBlob,
          processedBlob: fakeBlob,
          thumbBlob: fakeBlob,
          quad: DEFAULT_QUAD,
          filter: 'magic',
          rotation: 0,
          adjustments: { brightness: 12, contrast: -6 },
          width: 1000,
          height: 1400,
          annotations: [],
          createdAt: 1700000000000,
        },
      ],
      signatures: [
        {
          id: 'sig_1',
          name: 'Chữ ký chính',
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          aspectRatio: 0.4,
          createdAt: 1700000000000,
        },
      ],
      settings: { ...DEFAULT_SETTINGS },
    });

    const zippedBytes = await zip.generateAsync({ type: 'uint8array' });
    const parsed = await parseBackupZip(zippedBytes);

    expect(parsed.manifest.app).toBe('HanScanner');
    expect(parsed.manifest.documents).toHaveLength(1);
    expect(parsed.manifest.documents[0].title).toBe('Hóa đơn điện lực');
    expect(parsed.manifest.documents[0].tags).toEqual(['Hóa đơn', 'Cá nhân']);
    expect(parsed.manifest.pages).toHaveLength(1);
    expect(parsed.manifest.pages[0].adjustments).toEqual({ brightness: 12, contrast: -6 });
    expect(parsed.manifest.signatures[0].name).toBe('Chữ ký chính');
    expect(parsed.pageBlobs.get('pg_1')?.originalBlob.size).toBe(4);
  });

  it('rejects malformed backup files missing manifest.json', async () => {
    const JSZip = (await import('jszip')).default;
    const emptyZip = new JSZip();
    emptyZip.file('hello.txt', 'not a backup');
    const bytes = await emptyZip.generateAsync({ type: 'uint8array' });

    await expect(parseBackupZip(bytes)).rejects.toThrow(/manifest\.json/);
  });
});
