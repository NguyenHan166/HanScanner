import { detectDocumentQuadFromPixels } from './edgeDetect';
import { applyFilterToPixels } from './filters';
import type { FilterType, PageAdjustments, Quad } from './types';
import { warpPerspectivePixels } from './warp';

export type WorkerRequest =
  | {
      id: number;
      type: 'detect';
      buffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | {
      id: number;
      type: 'warpAndFilter';
      buffer: ArrayBuffer;
      srcW: number;
      srcH: number;
      quad: Quad;
      outW: number;
      outH: number;
      filter: FilterType;
      adjustments?: PageAdjustments;
    }
  | {
      id: number;
      type: 'filterOnly';
      buffer: ArrayBuffer;
      width: number;
      height: number;
      filter: FilterType;
      adjustments?: PageAdjustments;
    };

export type WorkerResponse =
  | {
      id: number;
      type: 'detect';
      quad: Quad;
      confidence: number;
    }
  | {
      id: number;
      type: 'image';
      buffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | {
      id: number;
      type: 'error';
      message: string;
    };

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
}

const ctx = self as unknown as WorkerScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'detect') {
      const rgba = new Uint8ClampedArray(req.buffer);
      const result = detectDocumentQuadFromPixels(rgba, req.width, req.height);
      const resp: WorkerResponse = {
        id: req.id,
        type: 'detect',
        quad: result.quad,
        confidence: result.confidence,
      };
      ctx.postMessage(resp);
      return;
    }

    if (req.type === 'warpAndFilter') {
      const src = new Uint8ClampedArray(req.buffer);
      const warped = warpPerspectivePixels(
        src,
        req.srcW,
        req.srcH,
        req.quad,
        req.outW,
        req.outH
      );
      const filtered = applyFilterToPixels(
        warped,
        req.outW,
        req.outH,
        req.filter,
        req.adjustments
      );
      const outBuffer = filtered.buffer.slice(
        filtered.byteOffset,
        filtered.byteOffset + filtered.byteLength
      ) as ArrayBuffer;
      const resp: WorkerResponse = {
        id: req.id,
        type: 'image',
        buffer: outBuffer,
        width: req.outW,
        height: req.outH,
      };
      ctx.postMessage(resp, [outBuffer]);
      return;
    }

    if (req.type === 'filterOnly') {
      const src = new Uint8ClampedArray(req.buffer);
      const filtered = applyFilterToPixels(
        src,
        req.width,
        req.height,
        req.filter,
        req.adjustments
      );
      const outBuffer = filtered.buffer.slice(
        filtered.byteOffset,
        filtered.byteOffset + filtered.byteLength
      ) as ArrayBuffer;
      const resp: WorkerResponse = {
        id: req.id,
        type: 'image',
        buffer: outBuffer,
        width: req.width,
        height: req.height,
      };
      ctx.postMessage(resp, [outBuffer]);
    }
  } catch (err) {
    const resp: WorkerResponse = {
      id: req.id,
      type: 'error',
      message: err instanceof Error ? err.message : 'Worker processing error',
    };
    ctx.postMessage(resp);
  }
};
