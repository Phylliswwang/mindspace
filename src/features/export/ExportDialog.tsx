import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FileImage, FileText, LoaderCircle, X } from 'lucide-react';
import { useDocStore } from '../../store/documentStore';
import { useUiStore, type ExportFormat } from '../../store/uiStore';
import { NumberInput, Segmented } from '../inspector/controls';
import {
  collectExportScope,
  computeExportBounds,
  effectiveRatio,
  estimatePdfPages,
  resolvePdfPageSize,
  runExport,
  type ExportRequest,
  type ExportScale,
  type ExportScope,
  type PdfOptions,
} from './exporter';

const SCALE_OPTIONS: { value: ExportScale; label: string; title: string }[] = [
  { value: 1, label: '1x', title: '标准清晰度（1 倍像素）' },
  { value: 2, label: '2x', title: '高清（2 倍像素）' },
  { value: 3, label: '3x', title: '超高清（3 倍像素）' },
];

const DEFAULT_PDF: PdfOptions = {
  pageSize: 'a4',
  customWidth: 210,
  customHeight: 297,
  orientation: 'portrait',
  fitMode: 'tile',
};

export function ExportDialog() {
  const open = useUiStore((s) => s.exportDialog.open);
  const format = useUiStore((s) => s.exportDialog.format);
  if (!open) return null;
  return <ExportDialogInner key={format} initialFormat={format} />;
}

function ExportDialogInner({ initialFormat }: { initialFormat: ExportFormat }) {
  const closeExport = useUiStore((s) => s.closeExport);
  const notify = useUiStore((s) => s.notify);
  const nodes = useDocStore((s) => s.nodes);
  const edges = useDocStore((s) => s.edges);

  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [scope, setScope] = useState<ExportScope>('all');
  const [scale, setScale] = useState<ExportScale>(2);
  const [background, setBackground] = useState<'white' | 'transparent'>('white');
  const [pdf, setPdf] = useState<PdfOptions>(DEFAULT_PDF);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        event.stopPropagation();
        closeExport();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [busy, closeExport]);

  const selectedCount = useMemo(() => nodes.filter((n) => n.selected).length, [nodes]);
  const effectiveScope: ExportScope = scope === 'selection' && selectedCount === 0 ? 'all' : scope;

  const scopeData = useMemo(() => {
    // collectExportScope reads the live store; nodes/edges are listed as deps to recompute.
    void nodes;
    void edges;
    return collectExportScope(effectiveScope);
  }, [effectiveScope, nodes, edges]);

  const bounds = useMemo(() => computeExportBounds(scopeData.nodes), [scopeData]);
  const masterRatio = format === 'pdf' ? Math.max(2, scale) : scale;
  const ratio = bounds ? effectiveRatio(bounds.width, bounds.height, masterRatio) : 1;
  const outputWidth = bounds ? Math.max(1, Math.round(bounds.width * ratio)) : 0;
  const outputHeight = bounds ? Math.max(1, Math.round(bounds.height * ratio)) : 0;
  const pageSize = resolvePdfPageSize(pdf);
  const pageCount = bounds ? estimatePdfPages(pdf, bounds.width, bounds.height, masterRatio) : 1;
  const isEmpty = scopeData.nodes.length === 0;

  const updatePdf = (patch: Partial<PdfOptions>) => setPdf((prev) => ({ ...prev, ...patch }));

  const handleExport = async () => {
    if (busy) return;
    setError(null);
    if (isEmpty || !bounds) {
      setError(
        effectiveScope === 'selection'
          ? '当前没有选中的节点，无法导出选中区域。'
          : '画布为空，请先添加一些内容再导出。',
      );
      return;
    }
    const request: ExportRequest = {
      format,
      scope: effectiveScope,
      scale,
      background,
      pdf,
    };
    setBusy(true);
    try {
      const result = await runExport(request);
      if (result.canceled) return;
      notify('success', `已导出：${result.path ?? ''}`);
      closeExport();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      notify('error', `导出失败：${message}`);
    } finally {
      setBusy(false);
    }
  };

  const isPdf = format === 'pdf';

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) closeExport();
      }}
    >
      <div className="modal export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title" data-testid="export-dialog">
        <div className="modal-head">
          <div className="modal-head-icon">{isPdf ? <FileText size={18} /> : <FileImage size={18} />}</div>
          <div className="modal-head-text">
            <h2 id="export-title">导出{isPdf ? ' PDF 文档' : ' PNG 图片'}</h2>
            <p>{isPdf ? '按页面尺寸自动分页或缩放至单页，适合打印与分享' : '按所选范围与清晰度导出高清位图'}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={closeExport}
            disabled={busy}
            aria-label="关闭导出对话框"
            data-testid="export-close-button"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <section className="export-section">
            <div className="export-section-title">导出格式</div>
            <Segmented<ExportFormat>
              ariaLabel="导出格式"
              value={format}
              options={[
                { value: 'png', label: 'PNG 图片', icon: <FileImage size={15} /> },
                { value: 'pdf', label: 'PDF 文档', icon: <FileText size={15} /> },
              ]}
              onChange={(value) => {
                setFormat(value);
                setError(null);
              }}
            />
          </section>

          <section className="export-section">
            <div className="export-section-title">导出范围</div>
            <div className="scope-options" role="radiogroup" aria-label="导出范围">
              <button
                type="button"
                role="radio"
                aria-checked={effectiveScope === 'all'}
                className={`scope-card${effectiveScope === 'all' ? ' is-active' : ''}`}
                onClick={() => setScope('all')}
                data-testid="export-scope-all"
              >
                <span className="scope-radio" />
                <span className="scope-card-text">
                  <span className="scope-card-title">全部内容</span>
                  <span className="scope-card-desc">导出整个画布中的所有节点与连接线</span>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={effectiveScope === 'selection'}
                className={`scope-card${effectiveScope === 'selection' ? ' is-active' : ''}`}
                onClick={() => setScope('selection')}
                disabled={selectedCount === 0}
                title={selectedCount === 0 ? '请先在画布上选中要导出的节点' : undefined}
                data-testid="export-scope-selection"
              >
                <span className="scope-radio" />
                <span className="scope-card-text">
                  <span className="scope-card-title">选中区域{selectedCount > 0 ? `（${selectedCount} 个节点）` : ''}</span>
                  <span className="scope-card-desc">
                    {selectedCount === 0 ? '当前没有选中任何节点' : '只导出选中的节点及它们之间的连接线'}
                  </span>
                </span>
              </button>
            </div>
          </section>

          {!isPdf && (
            <>
              <section className="export-section">
                <div className="export-section-title">清晰度</div>
                <Segmented<ExportScale>
                  ariaLabel="导出清晰度"
                  value={scale}
                  options={SCALE_OPTIONS}
                  onChange={setScale}
                />
                <p className="field-hint">数值越大图片越清晰、文件越大；超出安全尺寸时会自动降低倍率。</p>
              </section>
              <section className="export-section">
                <div className="export-section-title">背景</div>
                <Segmented<'white' | 'transparent'>
                  ariaLabel="导出背景"
                  value={background}
                  options={[
                    { value: 'white', label: '白色背景' },
                    { value: 'transparent', label: '透明背景' },
                  ]}
                  onChange={setBackground}
                />
              </section>
            </>
          )}

          {isPdf && (
            <>
              <section className="export-section">
                <div className="export-section-title">页面设置</div>
                <div className="export-field">
                  <span className="field-label">页面尺寸</span>
                  <Segmented<PdfOptions['pageSize']>
                    ariaLabel="PDF 页面尺寸"
                    value={pdf.pageSize}
                    options={[
                      { value: 'a4', label: 'A4（210 × 297 mm）' },
                      { value: 'a3', label: 'A3（297 × 420 mm）' },
                      { value: 'custom', label: '自定义' },
                    ]}
                    onChange={(value) => updatePdf({ pageSize: value })}
                  />
                </div>
                {pdf.pageSize === 'custom' && (
                  <div className="field-grid-2 export-custom-size">
                    <NumberInput
                      label="页面宽度"
                      value={pdf.customWidth}
                      min={50}
                      max={2000}
                      suffix="mm"
                      onChange={(value) => updatePdf({ customWidth: value })}
                    />
                    <NumberInput
                      label="页面高度"
                      value={pdf.customHeight}
                      min={50}
                      max={2000}
                      suffix="mm"
                      onChange={(value) => updatePdf({ customHeight: value })}
                    />
                  </div>
                )}
                <div className="export-field">
                  <span className="field-label">页面方向</span>
                  <Segmented<PdfOptions['orientation']>
                    ariaLabel="PDF 页面方向"
                    value={pdf.orientation}
                    options={[
                      { value: 'portrait', label: '纵向' },
                      { value: 'landscape', label: '横向' },
                    ]}
                    onChange={(value) => updatePdf({ orientation: value })}
                  />
                </div>
              </section>

              <section className="export-section">
                <div className="export-section-title">页面适配</div>
                <div className="scope-options" role="radiogroup" aria-label="PDF 页面适配">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={pdf.fitMode === 'single'}
                    className={`scope-card${pdf.fitMode === 'single' ? ' is-active' : ''}`}
                    onClick={() => updatePdf({ fitMode: 'single' })}
                    data-testid="export-fit-single"
                  >
                    <span className="scope-radio" />
                    <span className="scope-card-text">
                      <span className="scope-card-title">适应单页</span>
                      <span className="scope-card-desc">将全部内容等比缩放并居中到一页内，不裁剪任何内容</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={pdf.fitMode === 'tile'}
                    className={`scope-card${pdf.fitMode === 'tile' ? ' is-active' : ''}`}
                    onClick={() => updatePdf({ fitMode: 'tile' })}
                    data-testid="export-fit-tile"
                  >
                    <span className="scope-radio" />
                    <span className="scope-card-text">
                      <span className="scope-card-title">自动分页（保持可读字号）</span>
                      <span className="scope-card-desc">按页面大小将画布切片为多页，放大查看依然清晰</span>
                    </span>
                  </button>
                </div>
              </section>

              <section className="export-section">
                <div className="export-section-title">输出分辨率</div>
                <Segmented<ExportScale>
                  ariaLabel="PDF 输出分辨率"
                  value={scale}
                  options={SCALE_OPTIONS}
                  onChange={setScale}
                />
                <p className="field-hint">PDF 以高分辨率位图渲染页面，2x 及以上可获得更锐利的文字。</p>
              </section>
            </>
          )}

          <div className="export-summary" data-testid="export-summary">
            <div className="export-summary-row">
              <span>导出内容</span>
              <strong>
                {scopeData.nodes.length} 个节点 · {scopeData.edges.length} 条连接线
              </strong>
            </div>
            {bounds ? (
              isPdf ? (
                <>
                  <div className="export-summary-row">
                    <span>页面规格</span>
                    <strong>
                      {Math.round(pageSize.width * 10) / 10} × {Math.round(pageSize.height * 10) / 10} mm ·{' '}
                      {pdf.orientation === 'portrait' ? '纵向' : '横向'}
                    </strong>
                  </div>
                  <div className="export-summary-row">
                    <span>预计页数</span>
                    <strong data-testid="export-page-count">{pageCount} 页</strong>
                  </div>
                  <div className="export-summary-row">
                    <span>导出尺寸</span>
                    <strong>
                      {outputWidth} × {outputHeight} px
                    </strong>
                  </div>
                </>
              ) : (
                <>
                  <div className="export-summary-row">
                    <span>图片尺寸</span>
                    <strong data-testid="export-pixel-size">
                      {outputWidth} × {outputHeight} px
                    </strong>
                  </div>
                  <div className="export-summary-row">
                    <span>背景</span>
                    <strong>{background === 'white' ? '白色' : '透明'}</strong>
                  </div>
                </>
              )
            ) : (
              <div className="export-summary-row">
                <span>导出内容</span>
                <strong>暂无可导出内容</strong>
              </div>
            )}
          </div>

          {error && (
            <div className="export-error" role="alert" data-testid="export-error">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={closeExport} disabled={busy} data-testid="export-cancel-button">
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleExport()}
            disabled={busy || isEmpty}
            data-testid="export-confirm-button"
          >
            {busy ? <LoaderCircle size={15} className="spin" /> : isPdf ? <FileText size={15} /> : <FileImage size={15} />}
            {busy ? '正在导出…' : isPdf ? '导出 PDF' : '导出 PNG'}
          </button>
        </div>
      </div>
    </div>
  );
}
