import { useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { ExportSheet } from './components/ExportSheet';
import { InstallAppModal } from './components/InstallAppModal';
import { PdfToolsSheet } from './components/PdfToolsSheet';
import { SettingsSheet } from './components/SettingsSheet';
import { SignatureLibrarySheet } from './components/SignatureLibrarySheet';
import { SignaturePadModal } from './components/SignaturePadModal';
import {
  addPagesToDocument,
  createDocument,
  deleteDocument,
  deletePage,
  deleteSignature,
  getDocumentWithPages,
  getSettings,
  listDocuments,
  listSignatures,
  renameDocument,
  reorderPages,
  saveSignature,
  updateDocumentTags,
  updatePage,
  updatePageAnnotations,
  updateSettings,
  type NewPagePayload,
} from './db/repository';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type DocumentRecord,
  type PageRecord,
  type SignatureRecord,
} from './db/schema';
import {
  createSampleDocumentBlob,
  normalizeCaptureBlob,
  processPageBlob,
} from './engine/processor';
import type {
  AnnotationItem,
  DocumentMode,
  FilterType,
  PageAdjustments,
  Rotation,
} from './engine/types';
import { importPdfFileToPages } from './export/pdfTools';
import { createId, formatDefaultDocTitle } from './utils/format';
import { AnnotateView } from './views/AnnotateView';
import { CropView, type CropQueueItem, type CropResult } from './views/CropView';
import { DocumentView } from './views/DocumentView';
import { HomeView } from './views/HomeView';
import { IdCardView, type IdCardSide } from './views/IdCardView';
import { ScannerView } from './views/ScannerView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Screen =
  | 'home'
  | 'scanner'
  | 'crop'
  | 'id_card'
  | 'document'
  | 'annotate';

type CropContext =
  | { kind: 'new_doc'; mode: DocumentMode }
  | { kind: 'append_doc'; docId: string }
  | { kind: 'recrop_page'; docId: string; pageId: string }
  | { kind: 'id_card_side'; side: IdCardSide };

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [settings, setSettings] = useState<AppSettings>(() => {
    const savedTheme =
      typeof localStorage !== 'undefined' && localStorage.getItem('hanscanner-theme') === 'light'
        ? 'light'
        : 'dark';
    return { ...DEFAULT_SETTINGS, theme: savedTheme };
  });

  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [signatures, setSignatures] = useState<SignatureRecord[]>([]);

  const [activeDoc, setActiveDoc] = useState<DocumentRecord | null>(null);
  const [activePages, setActivePages] = useState<PageRecord[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [processingPage, setProcessingPage] = useState(false);
  const [creatingSample, setCreatingSample] = useState(false);

  // Scanner state
  const [scannerMode, setScannerMode] = useState<DocumentMode>('document');
  const [scannerSingleShot, setScannerSingleShot] = useState(false);
  const [scannerTitle, setScannerTitle] = useState<string | undefined>(undefined);
  const scannerTargetRef = useRef<'new_doc' | 'append_doc' | 'id_front' | 'id_back'>('new_doc');

  // Crop queue state
  const [cropItems, setCropItems] = useState<CropQueueItem[]>([]);
  const cropContextRef = useRef<CropContext>({ kind: 'new_doc', mode: 'document' });

  // ID Card composer state
  const [idFrontBlob, setIdFrontBlob] = useState<Blob | null>(null);
  const [idBackBlob, setIdBackBlob] = useState<Blob | null>(null);

  // Sheets & Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [pdfToolsOpen, setPdfToolsOpen] = useState(false);
  const [sigLibOpen, setSigLibOpen] = useState(false);
  const [sigPadOpen, setSigPadOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<{
    doc: DocumentRecord;
    pages: PageRecord[];
    index: number;
  } | null>(null);

  // PWA Install Prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  const applyThemeToDom = useCallback((theme: 'dark' | 'light') => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F4F6FA' : '#0A0E17');
    try {
      localStorage.setItem('hanscanner-theme', theme);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [docs, sigs] = await Promise.all([listDocuments(), listSignatures()]);
    setDocuments(docs);
    setSignatures(sigs);
  }, []);

  useEffect(() => {
    let alive = true;
    async function bootstrap() {
      try {
        const [loadedSettings, docs, sigs] = await Promise.all([
          getSettings(),
          listDocuments(),
          listSignatures(),
        ]);
        if (!alive) return;
        setSettings(loadedSettings);
        applyThemeToDom(loadedSettings.theme);
        setDocuments(docs);
        setSignatures(sigs);
      } finally {
        if (alive) setLoadingDocs(false);
      }
    }
    bootstrap();

    const checkStandalone = () => {
      const mql = window.matchMedia('(display-mode: standalone)');
      const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
      setIsStandalone(mql.matches || navStandalone);
    };
    checkStandalone();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      alive = false;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [applyThemeToDom]);

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    if (partial.theme) applyThemeToDom(partial.theme);
    const next = await updateSettings(partial);
    setSettings(next);
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleUpdateSettings({ theme: nextTheme });
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      toast.success('Đã cài đặt HanScanner lên thiết bị');
    }
  };

  const openDocumentById = async (docId: string, pageIdx = 0) => {
    const res = await getDocumentWithPages(docId);
    if (!res) {
      toast.error('Không tìm thấy tài liệu');
      return;
    }
    setActiveDoc(res.doc);
    setActivePages(res.pages);
    setActivePageIndex(Math.min(pageIdx, Math.max(0, res.pages.length - 1)));
    setScreen('document');
  };

  const startNewScan = () => {
    scannerTargetRef.current = 'new_doc';
    setScannerMode('document');
    setScannerSingleShot(false);
    setScannerTitle(undefined);
    setScreen('scanner');
  };

  const startAddPageScan = () => {
    if (!activeDoc) return;
    scannerTargetRef.current = 'append_doc';
    setScannerMode('document');
    setScannerSingleShot(false);
    setScannerTitle('Thêm trang mới');
    setScreen('scanner');
  };

  const startIdCardFlow = () => {
    setIdFrontBlob(null);
    setIdBackBlob(null);
    setScreen('id_card');
  };

  const openScannerForIdSide = (side: IdCardSide) => {
    scannerTargetRef.current = side === 'front' ? 'id_front' : 'id_back';
    setScannerMode('id_card');
    setScannerSingleShot(true);
    setScannerTitle(side === 'front' ? 'Chụp mặt trước CCCD' : 'Chụp mặt sau CCCD');
    setScreen('scanner');
  };

  const handleImportPdfAsDoc = async (
    file: Blob,
    title: string,
    pageIndices?: number[]
  ) => {
    const toastId = toast.loading('Đang đọc các trang PDF...');
    try {
      const payloads = await importPdfFileToPages(file, {
        pageIndices,
        maxPages: 30,
        maxDim: 1800,
        onProgress: (done, total) => {
          toast.loading(`Đang nhập PDF (${done}/${total} trang)...`, { id: toastId });
        },
      });
      if (payloads.length === 0) {
        toast.error('Tệp PDF không có trang nào hợp lệ', { id: toastId });
        return;
      }
      const created = await createDocument(title, 'document', payloads, ['Công việc']);
      await refreshLibrary();
      setActiveDoc(created.doc);
      setActivePages(created.pages);
      setActivePageIndex(0);
      setScreen('document');
      toast.success(`Đã nhập ${payloads.length} trang PDF`, { id: toastId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc tệp PDF', { id: toastId });
    }
  };

  const handleImportFiles = async (files: File[]) => {
    const pdfFiles = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    const imgFiles = files.filter(
      (f) => !(f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    );

    if (pdfFiles.length > 0 && imgFiles.length === 0) {
      const first = pdfFiles[0];
      await handleImportPdfAsDoc(first, first.name.replace(/\.pdf$/i, '') || formatDefaultDocTitle('PDF'));
      return;
    }

    if (imgFiles.length > 0) {
      try {
        const normalized = await Promise.all(
          imgFiles.map((f) => normalizeCaptureBlob(f, 2200, 0.91))
        );
        cropContextRef.current = { kind: 'new_doc', mode: 'document' };
        setCropItems(normalized.map((blob) => ({ id: createId('cap'), blob })));
        setScreen('crop');
      } catch {
        toast.error('Không thể đọc ảnh đã chọn');
      }
    }
  };

  const handleCreateSample = async () => {
    if (creatingSample) return;
    setCreatingSample(true);
    try {
      const sampleBlob = await createSampleDocumentBlob();
      cropContextRef.current = { kind: 'new_doc', mode: 'document' };
      setCropItems([{ id: createId('sample'), blob: sampleBlob }]);
      setScreen('crop');
    } catch {
      toast.error('Không thể tạo tài liệu mẫu');
    } finally {
      setCreatingSample(false);
    }
  };

  const handleScannerComplete = (blobs: Blob[], mode: DocumentMode) => {
    if (blobs.length === 0) {
      setScreen(scannerTargetRef.current === 'append_doc' ? 'document' : 'home');
      return;
    }

    const target = scannerTargetRef.current;
    if (target === 'id_front' || target === 'id_back') {
      const side: IdCardSide = target === 'id_front' ? 'front' : 'back';
      cropContextRef.current = { kind: 'id_card_side', side };
      setCropItems([{ id: createId('idcap'), blob: blobs[0] }]);
      setScreen('crop');
      return;
    }

    if (mode === 'id_card' && target === 'new_doc') {
      setIdFrontBlob(null);
      setIdBackBlob(null);
      cropContextRef.current = { kind: 'id_card_side', side: 'front' };
      setCropItems([{ id: createId('idcap'), blob: blobs[0] }]);
      setScreen('crop');
      return;
    }

    if (target === 'append_doc' && activeDoc) {
      cropContextRef.current = { kind: 'append_doc', docId: activeDoc.id };
    } else {
      cropContextRef.current = { kind: 'new_doc', mode: 'document' };
    }
    setCropItems(blobs.map((blob) => ({ id: createId('cap'), blob })));
    setScreen('crop');
  };

  const handleCropComplete = async (results: CropResult[]) => {
    const ctx = cropContextRef.current;

    if (ctx.kind === 'id_card_side') {
      const item = results[0];
      const out = await processPageBlob(item.blob, item.quad, 'original', item.rotation, 1400);
      if (ctx.side === 'front') setIdFrontBlob(out.processedBlob);
      else setIdBackBlob(out.processedBlob);
      setScreen('id_card');
      return;
    }

    if (ctx.kind === 'recrop_page') {
      const item = results[0];
      const targetPage = activePages.find((p) => p.id === ctx.pageId);
      if (!targetPage) {
        setScreen('document');
        return;
      }
      setProcessingPage(true);
      setScreen('document');
      try {
        const processed = await processPageBlob(
          targetPage.originalBlob,
          item.quad,
          targetPage.filter,
          item.rotation
        );
        await updatePage(targetPage.id, {
          quad: item.quad,
          rotation: item.rotation,
          processedBlob: processed.processedBlob,
          thumbBlob: processed.thumbBlob,
          width: processed.width,
          height: processed.height,
        });
        await openDocumentById(ctx.docId, activePageIndex);
        await refreshLibrary();
        toast.success('Đã cập nhật góc cắt trang');
      } finally {
        setProcessingPage(false);
      }
      return;
    }

    // Batch process new pages
    try {
      const payloads: NewPagePayload[] = [];
      for (const r of results) {
        const processed = await processPageBlob(
          r.blob,
          r.quad,
          settings.defaultFilter,
          r.rotation
        );
        payloads.push({
          originalBlob: r.blob,
          processedBlob: processed.processedBlob,
          thumbBlob: processed.thumbBlob,
          quad: r.quad,
          filter: settings.defaultFilter,
          rotation: r.rotation,
          width: processed.width,
          height: processed.height,
          annotations: [],
        });
      }

      if (ctx.kind === 'append_doc') {
        await addPagesToDocument(ctx.docId, payloads);
        await refreshLibrary();
        const fresh = await getDocumentWithPages(ctx.docId);
        if (fresh) {
          setActiveDoc(fresh.doc);
          setActivePages(fresh.pages);
          setActivePageIndex(fresh.pages.length - 1);
          setScreen('document');
        }
        toast.success(`Đã thêm ${payloads.length} trang mới`);
      } else {
        const created = await createDocument(
          formatDefaultDocTitle('Tài liệu'),
          ctx.mode,
          payloads
        );
        await refreshLibrary();
        setActiveDoc(created.doc);
        setActivePages(created.pages);
        setActivePageIndex(0);
        setScreen('document');
        toast.success(`Đã lưu tài liệu (${payloads.length} trang)`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Xử lý ảnh thất bại');
    }
  };

  const handleSaveIdCardA4 = async (result: {
    blob: Blob;
    thumbBlob: Blob;
    width: number;
    height: number;
    filter: FilterType;
  }) => {
    const payload: NewPagePayload = {
      originalBlob: result.blob,
      processedBlob: result.blob,
      thumbBlob: result.thumbBlob,
      quad: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      filter: result.filter,
      rotation: 0,
      width: result.width,
      height: result.height,
      annotations: [],
    };
    const created = await createDocument(
      formatDefaultDocTitle('CCCD'),
      'id_card',
      [payload],
      ['Giấy tờ']
    );
    await refreshLibrary();
    setActiveDoc(created.doc);
    setActivePages(created.pages);
    setActivePageIndex(0);
    setScreen('document');
    toast.success('Đã ghép và lưu CCCD lên trang A4');
  };

  const handleSelectFilter = async (filter: FilterType, applyAll: boolean) => {
    if (!activeDoc || activePages.length === 0) return;
    const targets = applyAll ? activePages : [activePages[activePageIndex]];
    setProcessingPage(true);
    try {
      for (const pg of targets) {
        const out = await processPageBlob(
          pg.originalBlob,
          pg.quad,
          filter,
          pg.rotation,
          2000,
          pg.adjustments
        );
        await updatePage(pg.id, {
          filter,
          processedBlob: out.processedBlob,
          thumbBlob: out.thumbBlob,
          width: out.width,
          height: out.height,
        });
      }
      const fresh = await getDocumentWithPages(activeDoc.id);
      if (fresh) {
        setActiveDoc(fresh.doc);
        setActivePages(fresh.pages);
      }
      await refreshLibrary();
    } catch {
      toast.error('Không thể áp dụng bộ lọc');
    } finally {
      setProcessingPage(false);
    }
  };

  const handleUpdateAdjustments = async (adjustments: PageAdjustments) => {
    const pg = activePages[activePageIndex];
    if (!activeDoc || !pg) return;
    setProcessingPage(true);
    try {
      const out = await processPageBlob(
        pg.originalBlob,
        pg.quad,
        pg.filter,
        pg.rotation,
        2000,
        adjustments
      );
      await updatePage(pg.id, {
        adjustments,
        processedBlob: out.processedBlob,
        thumbBlob: out.thumbBlob,
        width: out.width,
        height: out.height,
      });
      const fresh = await getDocumentWithPages(activeDoc.id);
      if (fresh) {
        setActiveDoc(fresh.doc);
        setActivePages(fresh.pages);
      }
      await refreshLibrary();
      toast.success('Đã cập nhật độ sáng & tương phản');
    } catch {
      toast.error('Không thể áp dụng chỉnh sáng');
    } finally {
      setProcessingPage(false);
    }
  };

  const handleRotatePage = async () => {
    const pg = activePages[activePageIndex];
    if (!activeDoc || !pg) return;
    setProcessingPage(true);
    try {
      const nextRot = ((pg.rotation + 90) % 360) as Rotation;
      const nextQuad: typeof pg.quad = [
        { x: 1 - pg.quad[3].y, y: pg.quad[3].x },
        { x: 1 - pg.quad[0].y, y: pg.quad[0].x },
        { x: 1 - pg.quad[1].y, y: pg.quad[1].x },
        { x: 1 - pg.quad[2].y, y: pg.quad[2].x },
      ];
      const out = await processPageBlob(
        pg.originalBlob,
        nextQuad,
        pg.filter,
        nextRot,
        2000,
        pg.adjustments
      );
      await updatePage(pg.id, {
        rotation: nextRot,
        quad: nextQuad,
        processedBlob: out.processedBlob,
        thumbBlob: out.thumbBlob,
        width: out.width,
        height: out.height,
      });
      const fresh = await getDocumentWithPages(activeDoc.id);
      if (fresh) {
        setActiveDoc(fresh.doc);
        setActivePages(fresh.pages);
      }
      await refreshLibrary();
    } finally {
      setProcessingPage(false);
    }
  };

  const handleMovePage = async (fromIdx: number, toIdx: number) => {
    if (!activeDoc || toIdx < 0 || toIdx >= activePages.length) return;
    const reordered = [...activePages];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    await reorderPages(
      activeDoc.id,
      reordered.map((p) => p.id)
    );
    const fresh = await getDocumentWithPages(activeDoc.id);
    if (fresh) {
      setActiveDoc(fresh.doc);
      setActivePages(fresh.pages);
      setActivePageIndex(toIdx);
    }
    await refreshLibrary();
  };

  const handleDeletePage = async (pageId: string) => {
    if (!activeDoc) return;
    const remaining = await deletePage(activeDoc.id, pageId);
    setActivePages(remaining);
    setActivePageIndex((curr) => Math.min(curr, Math.max(0, remaining.length - 1)));
    const fresh = await getDocumentWithPages(activeDoc.id);
    if (fresh) setActiveDoc(fresh.doc);
    await refreshLibrary();
    toast.success('Đã xóa trang');
  };

  const handleSaveAnnotations = async (annotations: AnnotationItem[]) => {
    const pg = activePages[activePageIndex];
    if (!activeDoc || !pg) return;
    await updatePageAnnotations(pg.id, annotations);
    const fresh = await getDocumentWithPages(activeDoc.id);
    if (fresh) {
      setActiveDoc(fresh.doc);
      setActivePages(fresh.pages);
    }
    await refreshLibrary();
    setScreen('document');
    toast.success('Đã lưu chữ ký & ghi chú');
  };

  const handleSaveSignature = async (payload: {
    name: string;
    dataUrl: string;
    aspectRatio: number;
  }) => {
    await saveSignature(payload.name, payload.dataUrl, payload.aspectRatio);
    setSignatures(await listSignatures());
    toast.success('Đã lưu chữ ký vào bộ sưu tập');
  };

  const handleDeleteSignature = async (id: string) => {
    await deleteSignature(id);
    setSignatures(await listSignatures());
    toast.success('Đã xóa chữ ký');
  };

  const handleQuickExport = async (doc: DocumentRecord) => {
    const fresh = await getDocumentWithPages(doc.id);
    if (!fresh || fresh.pages.length === 0) {
      toast.error('Tài liệu chưa có trang nào');
      return;
    }
    setExportTarget({ doc: fresh.doc, pages: fresh.pages, index: 0 });
  };

  return (
    <>
      <Toaster
        position="top-center"
        offset={64}
        mobileOffset={64}
        duration={2200}
        theme={settings.theme}
        toastOptions={{
          style: { fontFamily: 'Be Vietnam Pro, system-ui, sans-serif' },
        }}
      />

      {screen === 'home' && (
        <HomeView
          documents={documents}
          loading={loadingDocs}
          theme={settings.theme}
          isStandalone={isStandalone}
          creatingSample={creatingSample}
          onToggleTheme={handleToggleTheme}
          onOpenInstall={() => {
            if (installPrompt) {
              handleInstallApp();
            } else {
              setInstallModalOpen(true);
            }
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenSignatures={() => setSigLibOpen(true)}
          onOpenPdfTools={() => setPdfToolsOpen(true)}
          onStartScan={startNewScan}
          onStartIdCard={startIdCardFlow}
          onImportFiles={handleImportFiles}
          onCreateSample={handleCreateSample}
          onOpenDocument={(id) => openDocumentById(id)}
          onQuickExport={handleQuickExport}
          onRenameDocument={async (id, newTitle) => {
            await renameDocument(id, newTitle);
            await refreshLibrary();
            toast.success('Đã đổi tên tài liệu');
          }}
          onUpdateDocumentTags={async (id, tags) => {
            await updateDocumentTags(id, tags);
            await refreshLibrary();
            toast.success('Đã lưu thẻ phân loại');
          }}
          onDeleteDocument={async (id) => {
            await deleteDocument(id);
            await refreshLibrary();
            toast.success('Đã xóa tài liệu');
          }}
        />
      )}

      {screen === 'scanner' && (
        <ScannerView
          initialMode={scannerMode}
          singleShot={scannerSingleShot}
          autoDetectEnabled={settings.autoDetect}
          titleOverride={scannerTitle}
          onCancel={() => {
            const target = scannerTargetRef.current;
            if (target === 'append_doc') setScreen('document');
            else if (target === 'id_front' || target === 'id_back') setScreen('id_card');
            else setScreen('home');
          }}
          onComplete={handleScannerComplete}
          onUseSample={
            scannerTargetRef.current === 'new_doc' ? handleCreateSample : undefined
          }
        />
      )}

      {screen === 'crop' && (
        <CropView
          items={cropItems}
          autoDetectDefault={settings.autoDetect}
          onCancel={() => {
            const ctx = cropContextRef.current;
            if (ctx.kind === 'recrop_page' || ctx.kind === 'append_doc') setScreen('document');
            else if (ctx.kind === 'id_card_side') setScreen('id_card');
            else setScreen('home');
          }}
          onComplete={handleCropComplete}
        />
      )}

      {screen === 'id_card' && (
        <IdCardView
          frontBlob={idFrontBlob}
          backBlob={idBackBlob}
          onBack={() => setScreen('home')}
          onOpenScannerForSide={openScannerForIdSide}
          onSetSideBlob={(side, blob) => {
            cropContextRef.current = { kind: 'id_card_side', side };
            setCropItems([{ id: createId('idcap'), blob }]);
            setScreen('crop');
          }}
          onRecropSide={(side) => {
            const blob = side === 'front' ? idFrontBlob : idBackBlob;
            if (!blob) return;
            cropContextRef.current = { kind: 'id_card_side', side };
            setCropItems([{ id: createId('idrecrop'), blob }]);
            setScreen('crop');
          }}
          onSwapSides={() => {
            setIdFrontBlob(idBackBlob);
            setIdBackBlob(idFrontBlob);
          }}
          onSaveA4={handleSaveIdCardA4}
        />
      )}

      {screen === 'document' && activeDoc && (
        <DocumentView
          doc={activeDoc}
          pages={activePages}
          activeIndex={activePageIndex}
          processing={processingPage}
          onChangeIndex={setActivePageIndex}
          onBack={() => {
            refreshLibrary();
            setScreen('home');
          }}
          onRename={async (title) => {
            await renameDocument(activeDoc.id, title);
            setActiveDoc({ ...activeDoc, title });
            await refreshLibrary();
          }}
          onUpdateTags={async (tags) => {
            const clean = await updateDocumentTags(activeDoc.id, tags);
            setActiveDoc({ ...activeDoc, tags: clean });
            await refreshLibrary();
            toast.success('Đã cập nhật thẻ phân loại');
          }}
          onOpenExport={() =>
            setExportTarget({
              doc: activeDoc,
              pages: activePages,
              index: activePageIndex,
            })
          }
          onSelectFilter={handleSelectFilter}
          onUpdateAdjustments={handleUpdateAdjustments}
          onRotatePage={handleRotatePage}
          onRecropPage={() => {
            const pg = activePages[activePageIndex];
            if (!pg) return;
            cropContextRef.current = {
              kind: 'recrop_page',
              docId: activeDoc.id,
              pageId: pg.id,
            };
            setCropItems([
              {
                id: pg.id,
                blob: pg.originalBlob,
                initialQuad: pg.quad,
                initialRotation: pg.rotation,
              },
            ]);
            setScreen('crop');
          }}
          onOpenAnnotate={() => setScreen('annotate')}
          onAddPage={startAddPageScan}
          onMovePage={handleMovePage}
          onDeletePage={handleDeletePage}
        />
      )}

      {screen === 'annotate' && activePages[activePageIndex] && (
        <AnnotateView
          page={activePages[activePageIndex]}
          signatures={signatures}
          onCancel={() => setScreen('document')}
          onSave={handleSaveAnnotations}
          onOpenNewSignature={() => setSigPadOpen(true)}
        />
      )}

      {/* Sheets & Modals */}
      <ExportSheet
        isOpen={exportTarget !== null}
        doc={exportTarget?.doc ?? null}
        pages={exportTarget?.pages ?? []}
        currentPageIndex={exportTarget?.index ?? 0}
        defaultPdfSize={settings.defaultPdfSize}
        defaultQuality={settings.defaultQuality}
        onClose={() => setExportTarget(null)}
      />

      <SettingsSheet
        isOpen={settingsOpen}
        settings={settings}
        installPrompt={installPrompt}
        isStandalone={isStandalone}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onOpenSignatures={() => setSigLibOpen(true)}
        onDataRestored={refreshLibrary}
        onInstallApp={handleInstallApp}
      />

      <SignatureLibrarySheet
        isOpen={sigLibOpen}
        signatures={signatures}
        onClose={() => setSigLibOpen(false)}
        onAddNew={() => setSigPadOpen(true)}
        onDelete={handleDeleteSignature}
      />

      <SignaturePadModal
        isOpen={sigPadOpen}
        onClose={() => setSigPadOpen(false)}
        onSave={handleSaveSignature}
      />

      <PdfToolsSheet
        isOpen={pdfToolsOpen}
        documents={documents}
        onClose={() => setPdfToolsOpen(false)}
        onImportPdfAsDoc={handleImportPdfAsDoc}
      />

      <InstallAppModal
        isOpen={installModalOpen}
        installPrompt={installPrompt}
        onClose={() => setInstallModalOpen(false)}
        onInstallApp={handleInstallApp}
      />
    </>
  );
}

export default App;
