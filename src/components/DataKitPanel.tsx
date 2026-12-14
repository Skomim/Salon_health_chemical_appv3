import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  HardDrive,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { APPROVED_DATASET, REQUIRED_NOTICES } from '../config/datasetConfig';
import type { DatasetInfo } from '../types/salon';

interface DataKitPanelProps {
  datasetInfo: DatasetInfo | null;
  rememberOnDevice: boolean;
  onChangeRemember: (remember: boolean) => void;
  onSelectFile: (file: File) => Promise<void>;
  onRemoveLocalData: () => Promise<void>;
  importing: boolean;
  importProgress: { stage: string; percent: number } | null;
  importError: { message: string; recoveryHint?: string } | null;
  onDismissError: () => void;
  isModal?: boolean;
  onCloseModal?: () => void;
}

export const DataKitPanel: React.FC<DataKitPanelProps> = ({
  datasetInfo,
  rememberOnDevice,
  onChangeRemember,
  onSelectFile,
  onRemoveLocalData,
  importing,
  importProgress,
  importError,
  onDismissError,
  isModal = false,
  onCloseModal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    await onSelectFile(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (importing) return;
    await handleFiles(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!importing) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  return (
    <section
      aria-label={isModal ? 'Manage local database kit' : 'Open database kit'}
      className="space-y-6"
    >
      {isModal && (
        <div className="flex items-center justify-between gap-4 border-b border-[#E5E0D6] pb-4">
          <h2 className="text-lg font-semibold text-[#182026]">
            Local database status
          </h2>
          {onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              aria-label="Close database status dialog"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#4C5760] hover:bg-[#FAF8F4] hover:text-[#182026] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Active verified dataset status */}
      {datasetInfo && (
        <div className="rounded-xl border border-[#D8D1C5] bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F5A5F]">
                <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Verified database loaded on this device</span>
              </div>
              <p className="text-sm text-[#182026]">
                <span className="font-medium">Snapshot:</span>{' '}
                {datasetInfo.snapshotDate}
                <span aria-hidden="true"> · </span>
                <span className="font-medium">Source file:</span>{' '}
                {datasetInfo.sourceFilename}
              </p>
              <p className="text-xs text-[#4C5760] tabular-nums">
                {datasetInfo.counts.chemicals.toLocaleString()} tracked
                chemicals · {datasetInfo.counts.products.toLocaleString()}{' '}
                product records ·{' '}
                {datasetInfo.counts.totalHealthEffects.toLocaleString()} health
                &amp; GHS annotations · {datasetInfo.iconCount}/9 GHS icons
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#4C5760] border-t border-[#ECE7DF] pt-3">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {datasetInfo.persisted
                ? 'Saved locally in IndexedDB for offline reuse (dataset assets only; no search history stored).'
                : 'Session-only mode — database will need to be re-opened after closing this tab.'}
            </span>
          </div>

          {datasetInfo.storageMessage && (
            <div
              role="status"
              className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-3.5 py-2.5 text-xs text-[#6B3F0E]"
            >
              {datasetInfo.storageMessage}
            </div>
          )}

          {datasetInfo.importMode === 'sqlite-only' && (
            <div
              role="status"
              className="rounded-lg border border-[#E4C79B] bg-[#FDF6EC] px-3.5 py-2.5 text-xs text-[#6B3F0E]"
            >
              Loaded from standalone <code>salon.sqlite</code>. Pictograms are
              displayed as text labels. Open{' '}
              <strong>Salon-Database-Kit.zip</strong> below to attach the
              official GHS SVG icons.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE7DF] pt-3">
            <p className="text-xs font-mono text-[#4C5760] break-all">
              SHA-256: {datasetInfo.sha256.slice(0, 16)}…
              {datasetInfo.sha256.slice(-12)}
            </p>
            {!confirmRemove ? (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] bg-white text-xs font-medium text-[#8C2318] hover:bg-[#FFF5F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Remove local data</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#182026]">Remove saved kit?</span>
                <button
                  type="button"
                  onClick={async () => {
                    setConfirmRemove(false);
                    await onRemoveLocalData();
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#8C2318] text-xs font-medium text-white hover:bg-[#6E1A12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                >
                  Confirm remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D8D1C5] text-xs font-medium text-[#182026] hover:bg-[#FAF8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Open database kit dropzone + file picker */}
      <div className="rounded-xl border border-[#D8D1C5] bg-white p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-[#182026]">
            {datasetInfo
              ? 'Open or replace database kit'
              : 'Open database kit to begin'}
          </h3>
          <p className="text-sm text-[#4C5760] leading-relaxed">
            Select <strong>Salon-Database-Kit.zip</strong> from your device (or
            standalone <code>salon.sqlite</code> for text-only pictograms). The
            archive is read locally in your browser; scripts and extra files are
            ignored, and only the verified SQLite database and nine GHS icons
            are loaded.
          </p>
        </div>

        {/* Drag and drop zone */}
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            isDragging
              ? 'border-[#0F5A5F] bg-[#EEF6F6]'
              : 'border-[#CFC7B9] bg-[#FAF8F4]'
          }`}
        >
          <input
            ref={fileInputRef}
            id={isModal ? 'modal-kit-file-input' : 'main-kit-file-input'}
            type="file"
            accept=".zip,.sqlite,.db,application/zip,application/x-zip-compressed"
            onChange={(e) => void handleFiles(e.target.files)}
            disabled={importing}
            className="sr-only"
          />

          <div className="flex flex-col items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white border border-[#E5E0D6] text-[#0F5A5F]">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium text-[#182026]">
                Drag and drop Salon-Database-Kit.zip here
              </p>
              <p className="text-xs text-[#4C5760]">
                Accepts Salon-Database-Kit.zip or standalone salon.sqlite
              </p>
            </div>

            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F5A5F] text-sm font-medium text-white hover:bg-[#0B4549] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{importing ? 'Verifying kit…' : 'Open database kit'}</span>
            </button>
          </div>
        </div>

        {/* Remember on device option */}
        <label className="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberOnDevice}
            onChange={(e) => onChangeRemember(e.target.checked)}
            disabled={importing}
            className="mt-1 h-5 w-5 rounded border-[#9CA3AF] text-[#0F5A5F] accent-[#0F5A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F]"
          />
          <span className="text-sm text-[#182026] leading-snug">
            <strong className="font-medium">
              Remember this database on this device
            </strong>
            <span className="block text-xs text-[#4C5760] mt-0.5">
              Saves only the verified SQLite database and sanitized GHS icons in
              local browser storage (IndexedDB) for offline use. Search terms
              and health lookups are never saved. Uncheck for session-only use.
            </span>
          </span>
        </label>

        {/* Progress indicator */}
        {importing && importProgress && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-[#D8D1C5] bg-[#FAF8F4] p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#182026]">
              <span>{importProgress.stage}</span>
              <span className="tabular-nums">{importProgress.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E0D6]">
              <div
                className="h-full bg-[#0F5A5F] transition-all duration-150"
                style={{ width: `${importProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Error message with recovery instructions */}
        {importError && (
          <div
            role="alert"
            className="rounded-lg border border-[#D9A7A2] bg-[#FFF5F5] p-4 space-y-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 text-sm font-semibold text-[#8C2318]">
                <AlertTriangle
                  className="h-4 w-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Could not import database kit</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error message"
                className="text-xs text-[#8C2318] underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
            <p className="text-sm text-[#5C1710]">{importError.message}</p>
            {importError.recoveryHint && (
              <p className="text-xs text-[#5C1710]/90">
                <strong>What to do next:</strong> {importError.recoveryHint}
              </p>
            )}
          </div>
        )}

        {/* Verification expectations */}
        <div className="border-t border-[#ECE7DF] pt-3 text-xs text-[#4C5760] space-y-1">
          <p>
            <strong>Expected database SHA-256:</strong>{' '}
            <code className="font-mono break-all">
              {APPROVED_DATASET.sqliteSha256}
            </code>
          </p>
          <p>{REQUIRED_NOTICES.trackedOnly}</p>
        </div>
      </div>
    </section>
  );
};
