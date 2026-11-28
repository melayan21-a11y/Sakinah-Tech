import React, {useEffect, useState} from 'react';
import {Download, FileText, Share2, X} from 'lucide-react';
import {useOps} from '../context/OpsContext';
import {shareOrDownloadPdf} from '../utils/pdfGenerator';

export const PdfPreviewModal: React.FC = () => {
  const {pdfPreview, closePdfPreview} = useOps();
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    if (!pdfPreview) {
      setObjectUrl('');
      setFeedback('');
      return;
    }
    const url = URL.createObjectURL(pdfPreview.blob);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pdfPreview]);

  if (!pdfPreview) return null;

  const handleExport = async () => {
    const result = await shareOrDownloadPdf(
      pdfPreview.blob,
      pdfPreview.filename,
      pdfPreview.title
    );
    setFeedback(result === 'shared' ? 'Shared via device sheet.' : 'PDF downloaded.');
  };

  const handleDirectDownload = () => {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = pdfPreview.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setFeedback('PDF saved to downloads.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div className="w-full max-w-3xl h-[88vh] rounded-2xl bg-white dark:bg-[#102326] border border-[#DFDDD4] dark:border-[#213F45] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#DFDDD4] dark:border-[#213F45]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-[#D8A842] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#091819] dark:text-[#ECEAE2] truncate">
                {pdfPreview.title}
              </h3>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular truncate">
                {pdfPreview.filename}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closePdfPreview}
            aria-label="Close PDF preview"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#64787B] dark:text-[#9EB0B3] hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 bg-[#F6F5F0] dark:bg-[#091819] overflow-hidden">
          {objectUrl ? (
            <iframe
              src={objectUrl}
              title={pdfPreview.title}
              className="w-full h-full border-0"
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-[#9EB0B3]">
              Preparing PDF preview…
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#DFDDD4] dark:border-[#213F45] flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#102326]">
          <span className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
            {feedback || 'Ready for export or native share.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDirectDownload}
              className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-sm font-medium text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#e3b859]"
            >
              <Share2 className="w-4 h-4" />
              <span>Share PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
