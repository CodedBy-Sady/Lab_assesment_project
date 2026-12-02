import { useState, type ChangeEvent } from 'react';
import {
  REGISTER_CSV_TEMPLATE,
  commitRegisterImport,
  previewRegisterImportFile,
  type RegisterImportPreview,
} from '../services/importService';
import { Modal } from './Modal';
import { downloadCsvFile } from '../utils/download';

interface RegisterImportModalProps {
  open: boolean;
  today: string;
  onClose: () => void;
  onImported: (summary: string) => void;
}

export function RegisterImportModal({
  open,
  today,
  onClose,
  onImported,
}: RegisterImportModalProps) {
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<RegisterImportPreview | null>(null);

  const resetState = () => {
    setParsing(false);
    setSaving(false);
    setFileName('');
    setFileError(null);
    setPreview(null);
  };

  const handleClose = () => {
    if (parsing || saving) return;
    resetState();
    onClose();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setParsing(true);
    setFileError(null);
    setPreview(null);
    setFileName(file.name);

    const res = await previewRegisterImportFile(file, today);
    setParsing(false);

    if (!res.ok) {
      setFileError(res.errors.map((e) => e.message).join(' '));
      return;
    }
    setPreview(res.value);
  };

  const handleCommit = () => {
    if (!preview || preview.validCount === 0 || saving) return;
    setSaving(true);
    setFileError(null);

    const res = commitRegisterImport(preview, today);
    setSaving(false);

    if (!res.ok) {
      setFileError(res.errors.map((e) => e.message).join(' '));
      return;
    }

    const { productsCreated, batchesCreated, skippedDuplicates } = res.value;
    const summary = `Imported ${batchesCreated} batch(es) across ${productsCreated} new product(s)${
      skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate(s) skipped)` : ''
    }.`;
    resetState();
    onImported(summary);
  };

  return (
    <Modal
      open={open}
      title="Import Register (CSV / Excel)"
      onClose={handleClose}
      disableClose={parsing || saving}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <div>
            Upload a <code className="font-mono text-xs">.csv</code> or{' '}
            <code className="font-mono text-xs">.xlsx</code> file (max 5 MB, 20,000 rows).
            Suppliers must already exist before importing.
          </div>
          <button
            type="button"
            onClick={() => downloadCsvFile('register-template.csv', REGISTER_CSV_TEMPLATE)}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Download CSV template
          </button>
        </div>

        <div>
          <label
            htmlFor="register-import-file"
            className="block text-sm font-medium text-slate-700"
          >
            Spreadsheet file
          </label>
          <input
            id="register-import-file"
            type="file"
            accept=".csv,.xlsx"
            disabled={parsing || saving}
            onChange={handleFileChange}
            className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
          />
          {fileName && (
            <p className="mt-1 text-xs text-slate-500">Selected: {fileName}</p>
          )}
        </div>

        {parsing && (
          <p className="text-sm text-slate-600">Parsing and validating rows...</p>
        )}

        {fileError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {fileError}
          </div>
        )}

        {preview && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-xs font-medium text-emerald-700">Valid rows</div>
                <div className="mt-1 text-xl font-semibold text-emerald-900">
                  {preview.validCount}
                </div>
              </div>
              <div className="rounded-md border border-red-200 bg-red-50 p-3">
                <div className="text-xs font-medium text-red-700">Errors</div>
                <div className="mt-1 text-xl font-semibold text-red-900">
                  {preview.errorCount}
                </div>
              </div>
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                <div className="text-xs font-medium text-amber-700">
                  Duplicates (skipped)
                </div>
                <div className="mt-1 text-xl font-semibold text-amber-900">
                  {preview.duplicateCount}
                </div>
              </div>
            </div>

            {preview.errors.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  Row errors (invalid rows will be skipped)
                </h3>
                <div className="max-h-56 overflow-auto rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Row</th>
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {preview.errors.map((err, idx) => (
                        <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                          <td className="px-3 py-2 font-mono text-slate-700">
                            {err.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {err.field}
                          </td>
                          <td className="px-3 py-2 text-red-700">{err.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {preview.duplicateRows.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <span className="font-semibold">
                  {preview.duplicateRows.length} duplicate batch(es) skipped:
                </span>{' '}
                {preview.duplicateRows
                  .slice(0, 5)
                  .map((d) => `Row ${d.rowNumber} (${d.summary})`)
                  .join('; ')}
                {preview.duplicateRows.length > 5
                  ? ` and ${preview.duplicateRows.length - 5} more.`
                  : '.'}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={handleClose}
                disabled={saving}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={saving || preview.validCount === 0}
                className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {saving
                  ? 'Importing...'
                  : `Import valid rows (${preview.validCount})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
