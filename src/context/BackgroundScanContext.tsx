import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  analyzeMealApi,
  compressImageFile,
  isScanCancelledError,
  parseWorkoutPlanApi,
  SCAN_FAILED_FALLBACK_PL,
  scanNutritionLabelApi,
  type CompressedImage,
  type MealAnalysisResponse,
  type NutritionLabelScanResponse,
  type ParsedPlanApiResponse,
} from '../services/aiApi';
import { MEAL_TYPE_LABELS, type MealType } from '../types/app';
import { makeSafeId } from '../utils/workout';

export type BackgroundScanKind = 'nutrition_label' | 'meal_photo' | 'plan_photo';
export type BackgroundScanStatus = 'compressing' | 'scanning' | 'success' | 'error';

export interface BackgroundScanJob {
  id: string;
  kind: BackgroundScanKind;
  status: BackgroundScanStatus;
  minimized: boolean;
  previewUrl?: string;
  compressed?: CompressedImage;
  mealType?: MealType;
  description?: string;
  labelResult?: NutritionLabelScanResponse;
  mealResult?: MealAnalysisResponse;
  planResult?: ParsedPlanApiResponse;
  errorMessage?: string;
  createdAtMs: number;
}

export interface BackgroundScanIntent {
  kind: BackgroundScanKind;
  action: 'open_result' | 'manual';
  jobId?: string;
  nonce: number;
}

interface BackgroundScanContextValue {
  jobs: BackgroundScanJob[];
  pendingIntent: BackgroundScanIntent | null;
  startLabelScan: (file: File, mealType: MealType) => string;
  startMealPhotoScan: (params: {
    file?: File;
    compressed?: CompressedImage;
    description?: string;
    mealType: MealType;
  }) => string;
  startPlanPhotoScan: (params: {
    file?: File;
    compressed?: CompressedImage;
    note?: string;
  }) => string;
  cancelJob: (jobId: string) => void;
  retryJob: (jobId: string) => void;
  minimizeJob: (jobId: string, minimized?: boolean) => void;
  dismissJob: (jobId: string) => void;
  consumeJob: (jobId: string) => BackgroundScanJob | null;
  triggerIntent: (intent: Omit<BackgroundScanIntent, 'nonce'>) => void;
  clearIntent: () => void;
}

const BackgroundScanContext = createContext<BackgroundScanContextValue | null>(null);

const SCAN_TIMEOUT_MS = 20_000;
const SCAN_RETRIES = 2;

export const BackgroundScanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [jobs, setJobs] = useState<BackgroundScanJob[]>([]);
  const [pendingIntent, setPendingIntent] = useState<BackgroundScanIntent | null>(null);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const jobsRef = useRef<BackgroundScanJob[]>([]);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      controllers.forEach((ctrl) => ctrl.abort());
      controllers.clear();
    };
  }, []);

  const updateJob = useCallback(
    (jobId: string, patch: Partial<BackgroundScanJob> | ((prev: BackgroundScanJob) => BackgroundScanJob)) => {
      setJobs((prev) =>
        prev.map((job) => {
          if (job.id !== jobId) return job;
          return typeof patch === 'function' ? patch(job) : { ...job, ...patch };
        })
      );
    },
    []
  );

  const runJobExecution = useCallback(
    async (
      jobId: string,
      kind: BackgroundScanKind,
      params: {
        file?: File;
        compressed?: CompressedImage;
        mealType?: MealType;
        description?: string;
      }
    ) => {
      const existingCtrl = controllersRef.current.get(jobId);
      if (existingCtrl) {
        existingCtrl.abort();
      }
      const controller = new AbortController();
      controllersRef.current.set(jobId, controller);

      try {
        let compressed = params.compressed;
        if (!compressed) {
          if (!params.file) {
            throw new Error(SCAN_FAILED_FALLBACK_PL);
          }
          updateJob(jobId, { status: 'compressing', errorMessage: undefined });
          compressed = await compressImageFile(params.file);
          if (controller.signal.aborted) return;
          updateJob(jobId, {
            compressed,
            previewUrl: compressed.previewUrl,
            status: 'scanning',
          });
        } else {
          updateJob(jobId, {
            compressed,
            previewUrl: compressed.previewUrl,
            status: 'scanning',
            errorMessage: undefined,
          });
        }

        if (kind === 'nutrition_label') {
          const scanned = await scanNutritionLabelApi(
            {
              imageBase64: compressed.base64,
              imageMimeType: compressed.mimeType,
            },
            {
              signal: controller.signal,
              timeoutMs: SCAN_TIMEOUT_MS,
              retries: SCAN_RETRIES,
            }
          );
          if (controller.signal.aborted) return;
          updateJob(jobId, {
            status: 'success',
            minimized: false,
            labelResult: scanned,
            errorMessage: undefined,
          });
        } else if (kind === 'meal_photo') {
          const mealTypeLabel = params.mealType ? MEAL_TYPE_LABELS[params.mealType] : undefined;
          const analyzed = await analyzeMealApi(
            {
              description: params.description?.trim() || undefined,
              imageBase64: compressed.base64,
              imageMimeType: compressed.mimeType,
              mealType: mealTypeLabel,
            },
            {
              signal: controller.signal,
              timeoutMs: SCAN_TIMEOUT_MS,
              retries: SCAN_RETRIES,
            }
          );
          if (controller.signal.aborted) return;
          if (!analyzed.ingredients || analyzed.ingredients.length === 0) {
            throw new Error(SCAN_FAILED_FALLBACK_PL);
          }
          updateJob(jobId, {
            status: 'success',
            minimized: false,
            mealResult: analyzed,
            errorMessage: undefined,
          });
        } else {
          const parsed = await parseWorkoutPlanApi(
            {
              imageBase64: compressed.base64,
              imageMimeType: compressed.mimeType,
              rawText: params.description?.trim() || undefined,
            },
            {
              signal: controller.signal,
              timeoutMs: SCAN_TIMEOUT_MS,
              retries: SCAN_RETRIES,
            }
          );
          if (controller.signal.aborted) return;
          if (!parsed.days || parsed.days.length === 0) {
            throw new Error(SCAN_FAILED_FALLBACK_PL);
          }
          updateJob(jobId, {
            status: 'success',
            minimized: false,
            planResult: parsed,
            errorMessage: undefined,
          });
        }
      } catch (error) {
        if (controller.signal.aborted || isScanCancelledError(error)) {
          return;
        }
        updateJob(jobId, {
          status: 'error',
          minimized: false,
          errorMessage: SCAN_FAILED_FALLBACK_PL,
        });
      } finally {
        if (controllersRef.current.get(jobId) === controller) {
          controllersRef.current.delete(jobId);
        }
      }
    },
    [updateJob]
  );

  const enqueueJob = useCallback(
    (
      kind: BackgroundScanKind,
      params: {
        file?: File;
        compressed?: CompressedImage;
        mealType?: MealType;
        description?: string;
      }
    ): string => {
      // Cancel any older job of the exact same kind so results stay clean and predictable
      const stale = jobsRef.current.filter((j) => j.kind === kind);
      stale.forEach((j) => {
        const ctrl = controllersRef.current.get(j.id);
        if (ctrl) {
          ctrl.abort();
          controllersRef.current.delete(j.id);
        }
      });

      const id = makeSafeId('scan');
      const newJob: BackgroundScanJob = {
        id,
        kind,
        status: params.compressed ? 'scanning' : 'compressing',
        minimized: false,
        previewUrl: params.compressed?.previewUrl,
        compressed: params.compressed,
        mealType: params.mealType,
        description: params.description,
        createdAtMs: Date.now(),
      };

      setJobs((prev) => [newJob, ...prev.filter((j) => j.kind !== kind)]);
      void runJobExecution(id, kind, params);
      return id;
    },
    [runJobExecution]
  );

  const startLabelScan = useCallback(
    (file: File, mealType: MealType) => enqueueJob('nutrition_label', { file, mealType }),
    [enqueueJob]
  );

  const startMealPhotoScan = useCallback(
    (params: {
      file?: File;
      compressed?: CompressedImage;
      description?: string;
      mealType: MealType;
    }) => enqueueJob('meal_photo', params),
    [enqueueJob]
  );

  const startPlanPhotoScan = useCallback(
    (params: { file?: File; compressed?: CompressedImage; note?: string }) =>
      enqueueJob('plan_photo', {
        file: params.file,
        compressed: params.compressed,
        description: params.note,
      }),
    [enqueueJob]
  );

  const cancelJob = useCallback((jobId: string) => {
    const ctrl = controllersRef.current.get(jobId);
    if (ctrl) {
      ctrl.abort();
      controllersRef.current.delete(jobId);
    }
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const dismissJob = useCallback((jobId: string) => {
    const ctrl = controllersRef.current.get(jobId);
    if (ctrl) {
      ctrl.abort();
      controllersRef.current.delete(jobId);
    }
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const minimizeJob = useCallback(
    (jobId: string, minimized = true) => {
      updateJob(jobId, { minimized });
    },
    [updateJob]
  );

  const retryJob = useCallback(
    (jobId: string) => {
      const target = jobsRef.current.find((j) => j.id === jobId);
      if (!target || !target.compressed) return;
      void runJobExecution(target.id, target.kind, {
        compressed: target.compressed,
        mealType: target.mealType,
        description: target.description,
      });
    },
    [runJobExecution]
  );

  const consumeJob = useCallback((jobId: string): BackgroundScanJob | null => {
    const found = jobsRef.current.find((j) => j.id === jobId) || null;
    if (found) {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    }
    return found;
  }, []);

  const triggerIntent = useCallback((intent: Omit<BackgroundScanIntent, 'nonce'>) => {
    setPendingIntent({ ...intent, nonce: Date.now() });
  }, []);

  const clearIntent = useCallback(() => {
    setPendingIntent(null);
  }, []);

  return (
    <BackgroundScanContext.Provider
      value={{
        jobs,
        pendingIntent,
        startLabelScan,
        startMealPhotoScan,
        startPlanPhotoScan,
        cancelJob,
        retryJob,
        minimizeJob,
        dismissJob,
        consumeJob,
        triggerIntent,
        clearIntent,
      }}
    >
      {children}
    </BackgroundScanContext.Provider>
  );
};

export function useBackgroundScan(): BackgroundScanContextValue {
  const ctx = useContext(BackgroundScanContext);
  if (!ctx) {
    throw new Error('useBackgroundScan musi być używane wewnątrz BackgroundScanProvider.');
  }
  return ctx;
}
