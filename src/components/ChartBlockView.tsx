import React, { useMemo } from 'react';
import type { ChartBlock, ChartKind, ChartPalette, TableBlock } from '../types/document';
import { colIndexToLabel, evaluateTable } from '../utils/formulaEngine';

const PALETTES: Record<ChartPalette, string[]> = {
  corporate: ['#1e3a8a', '#2563eb', '#0ea5e9', '#64748b', '#0f766e', '#f59e0b'],
  emerald: ['#065f46', '#059669', '#10b981', '#34d399', '#14b8a6', '#0f766e'],
  sunset: ['#9a3412', '#ea580c', '#f59e0b', '#e11d48', '#be123c', '#7c2d12'],
  monochrome: ['#0f172a', '#334155', '#64748b', '#94a3b8', '#475569', '#cbd5e1'],
};

interface ChartBlockViewProps {
  block: ChartBlock;
  allTables: TableBlock[];
  isActive: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: ChartBlock) => void;
}

export const ChartBlockView: React.FC<ChartBlockViewProps> = ({
  block,
  allTables,
  isActive,
  isMeasurement = false,
  onFocus,
  onUpdate,
}) => {
  const sourceTable = useMemo(
    () => allTables.find((t) => t.id === block.sourceTableId) ?? allTables[0] ?? null,
    [allTables, block.sourceTableId]
  );

  const seriesData = useMemo(() => {
    if (!sourceTable) return { labels: [] as string[], series: [] as { name: string; values: number[] }[] };
    const ev = evaluateTable(sourceTable.rows, allTables);
    const startRow = sourceTable.hasHeaderRow ? 1 : 0;
    const labels: string[] = [];
    const safeCols = (block.valueCols.length > 0 ? block.valueCols : [Math.min(1, (sourceTable.rows[0]?.length ?? 1) - 1)])
      .filter((c) => c >= 0 && c < (sourceTable.rows[0]?.length ?? 1));

    const series = safeCols.map((cIdx) => ({
      name:
        sourceTable.hasHeaderRow && sourceTable.rows[0]?.[cIdx]?.raw
          ? sourceTable.rows[0][cIdx].raw
          : `Col ${colIndexToLabel(cIdx)}`,
      values: [] as number[],
    }));

    for (let r = startRow; r < sourceTable.rows.length; r++) {
      const lbl = (ev[r]?.[block.labelCol]?.display ?? sourceTable.rows[r]?.[block.labelCol]?.raw ?? '').trim();
      const rowHasNum = safeCols.some((cIdx) => {
        const v = ev[r]?.[cIdx]?.value;
        return typeof v === 'number' && Number.isFinite(v);
      });
      if (!lbl && !rowHasNum) continue;
      // Skip obvious Total summary rows from pie/bar charts automatically if label is "Total"
      if (/^total$/i.test(lbl)) continue;
      labels.push(lbl || `Row ${r + 1}`);
      safeCols.forEach((cIdx, sIdx) => {
        const rawV = ev[r]?.[cIdx]?.value;
        const parsed = typeof rawV === 'number' && Number.isFinite(rawV) ? rawV : Number(String(ev[r]?.[cIdx]?.display ?? '').replace(/[^0-9.-]/g, ''));
        series[sIdx].values.push(Number.isFinite(parsed) ? parsed : 0);
      });
    }
    return { labels, series };
  }, [allTables, block.labelCol, block.valueCols, sourceTable]);

  const colors = PALETTES[block.palette] ?? PALETTES.corporate;
  const W = 580;
  const H = Math.max(180, block.heightPx || 240);
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allVals = seriesData.series.flatMap((s) => s.values);
  const maxVal = Math.max(1, ...allVals.map((v) => Math.max(0, v)));
  const niceMax = Math.ceil(maxVal * 1.15);

  const renderSvg = () => {
    if (seriesData.labels.length === 0 || seriesData.series.length === 0) {
      return (
        <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: '#64748b' }}>
          No numeric data linked yet. Add numbers to the source table or adjust Label/Value columns.
        </div>
      );
    }

    if (block.chartKind === 'pie') {
      const vals = seriesData.series[0].values.map((v) => Math.max(0, v));
      const sum = vals.reduce((a, b) => a + b, 0) || 1;
      const cx = 160;
      const cy = H / 2;
      const r = Math.min(82, H * 0.36);
      let angle = -Math.PI / 2;

      return (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block' }}>
          {vals.map((val, idx) => {
            const frac = val / sum;
            const nextAngle = angle + frac * Math.PI * 2;
            const x1 = cx + r * Math.cos(angle);
            const y1 = cy + r * Math.sin(angle);
            const x2 = cx + r * Math.cos(nextAngle);
            const y2 = cy + r * Math.sin(nextAngle);
            const large = frac > 0.5 ? 1 : 0;
            const d =
              frac >= 0.999
                ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
            angle = nextAngle;
            return <path key={idx} d={d} fill={colors[idx % colors.length]} stroke="#ffffff" strokeWidth={1.5} />;
          })}
          <circle cx={cx} cy={cy} r={r * 0.42} fill="#ffffff" />
          <text x={cx} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">
            {sum.toLocaleString()}
          </text>
          {/* Pie Legend */}
          {seriesData.labels.map((lbl, idx) => {
            const ly = 36 + idx * 20;
            const pct = ((vals[idx] / sum) * 100).toFixed(1);
            return (
              <g key={idx}>
                <rect x={285} y={ly - 9} width={11} height={11} rx={2} fill={colors[idx % colors.length]} />
                <text x={302} y={ly} fontSize={11} fill="#334155">
                  {lbl.slice(0, 26)} {block.showValues ? `(${pct}%)` : ''}
                </text>
              </g>
            );
          })}
        </svg>
      );
    }

    const groupW = plotW / Math.max(1, seriesData.labels.length);
    const barCount = seriesData.series.length;
    const barW = Math.min(34, (groupW * 0.7) / Math.max(1, barCount));
    const yTicks = 4;

    return (
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block' }}>
        {/* Horizontal gridlines */}
        {Array.from({ length: yTicks + 1 }, (_, t) => {
          const val = (niceMax / yTicks) * t;
          const y = padT + plotH - (val / niceMax) * plotH;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeWidth={1} />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize={9.5} fill="#64748b">
                {Math.round(val).toLocaleString()}
              </text>
            </g>
          );
        })}

        {/* Bars or Lines */}
        {block.chartKind === 'bar'
          ? seriesData.labels.map((lbl, i) => {
              const gx = padL + i * groupW + (groupW - barW * barCount) / 2;
              return (
                <g key={i}>
                  {seriesData.series.map((s, sIdx) => {
                    const v = Math.max(0, s.values[i] ?? 0);
                    const bh = (v / niceMax) * plotH;
                    const bx = gx + sIdx * barW;
                    const by = padT + plotH - bh;
                    return (
                      <g key={sIdx}>
                        <rect
                          x={bx}
                          y={by}
                          width={Math.max(4, barW - 2)}
                          height={bh}
                          rx={2}
                          fill={colors[sIdx % colors.length]}
                        />
                        {block.showValues && (
                          <text x={bx + (barW - 2) / 2} y={by - 4} textAnchor="middle" fontSize={8.5} fill="#334155">
                            {v}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <text
                    x={padL + i * groupW + groupW / 2}
                    y={H - padB + 15}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="#334155"
                  >
                    {lbl.slice(0, 14)}
                  </text>
                </g>
              );
            })
          : seriesData.series.map((s, sIdx) => {
              const pts = seriesData.labels.map((_, i) => {
                const v = Math.max(0, s.values[i] ?? 0);
                const px = padL + i * groupW + groupW / 2;
                const py = padT + plotH - (v / niceMax) * plotH;
                return { px, py, v };
              });
              const pathD = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.px} ${p.py}`).join(' ');
              return (
                <g key={sIdx}>
                  <path d={pathD} fill="none" stroke={colors[sIdx % colors.length]} strokeWidth={2.5} />
                  {pts.map((p, idx) => (
                    <g key={idx}>
                      <circle cx={p.px} cy={p.py} r={4} fill={colors[sIdx % colors.length]} stroke="#ffffff" strokeWidth={1.5} />
                      {block.showValues && (
                        <text x={p.px} y={p.py - 8} textAnchor="middle" fontSize={9} fill="#334155">
                          {p.v}
                        </text>
                      )}
                      {sIdx === 0 && (
                        <text x={p.px} y={H - padB + 15} textAnchor="middle" fontSize={9.5} fill="#334155">
                          {seriesData.labels[idx].slice(0, 14)}
                        </text>
                      )}
                    </g>
                  ))}
                </g>
              );
            })}

        {/* Legend */}
        {block.showLegend && (
          <g transform={`translate(${padL}, ${H - 10})`}>
            {seriesData.series.map((s, sIdx) => (
              <g key={sIdx} transform={`translate(${sIdx * 115}, 0)`}>
                <rect x={0} y={-8} width={10} height={10} rx={2} fill={colors[sIdx % colors.length]} />
                <text x={14} y={0} fontSize={9.5} fill="#334155">
                  {s.name.slice(0, 16)}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>
    );
  };

  const colCount = sourceTable?.rows[0]?.length ?? 1;

  return (
    <div
      style={{
        border: '1px solid #cbd5e1',
        borderRadius: 6,
        padding: '10px 14px',
        background: '#ffffff',
        margin: '6px 0',
      }}
      onClick={onFocus}
    >
      {isActive && !isMeasurement && (
        <div
          className="no-print"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            background: '#f1f5f9',
            border: '1px solid #cbd5e1',
            borderRadius: 5,
            fontSize: 11,
            marginBottom: 8,
          }}
        >
          <select
            className="tool-select"
            style={{ height: 24, fontSize: 11 }}
            value={block.chartKind}
            onChange={(e) => onUpdate({ ...block, chartKind: e.target.value as ChartKind })}
          >
            <option value="bar">Bar Chart</option>
            <option value="line">Line Chart</option>
            <option value="pie">Pie / Donut</option>
          </select>
          <select
            className="tool-select"
            style={{ height: 24, fontSize: 11, maxWidth: 160 }}
            value={sourceTable?.id ?? ''}
            onChange={(e) => onUpdate({ ...block, sourceTableId: e.target.value })}
          >
            {allTables.map((t, idx) => (
              <option key={t.id} value={t.id}>
                Table {idx + 1}{t.caption ? `: ${t.caption.slice(0, 20)}` : ''}
              </option>
            ))}
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            Label:
            <select
              className="tool-select"
              style={{ height: 24, fontSize: 11 }}
              value={block.labelCol}
              onChange={(e) => onUpdate({ ...block, labelCol: Number(e.target.value) })}
            >
              {Array.from({ length: colCount }, (_, i) => (
                <option key={i} value={i}>
                  Col {colIndexToLabel(i)}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            Value:
            <select
              className="tool-select"
              style={{ height: 24, fontSize: 11 }}
              value={block.valueCols[0] ?? 1}
              onChange={(e) => onUpdate({ ...block, valueCols: [Number(e.target.value)] })}
            >
              {Array.from({ length: colCount }, (_, i) => (
                <option key={i} value={i}>
                  Col {colIndexToLabel(i)}
                </option>
              ))}
            </select>
          </label>
          <select
            className="tool-select"
            style={{ height: 24, fontSize: 11 }}
            value={block.palette}
            onChange={(e) => onUpdate({ ...block, palette: e.target.value as ChartPalette })}
          >
            <option value="corporate">Corporate</option>
            <option value="emerald">Emerald</option>
            <option value="sunset">Sunset</option>
            <option value="monochrome">Mono</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <input type="checkbox" checked={block.showValues} onChange={(e) => onUpdate({ ...block, showValues: e.target.checked })} />
            Labels
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <input type="checkbox" checked={block.showLegend} onChange={(e) => onUpdate({ ...block, showLegend: e.target.checked })} />
            Legend
          </label>
        </div>
      )}

      {!isMeasurement ? (
        <input
          className="cover-editable-input"
          value={block.title}
          placeholder="Chart Title..."
          onChange={(e) => onUpdate({ ...block, title: e.target.value })}
          style={{ fontSize: '11pt', fontWeight: 700, color: '#0f172a', textAlign: 'center', marginBottom: 4 }}
        />
      ) : (
        <div style={{ fontSize: '11pt', fontWeight: 700, color: '#0f172a', textAlign: 'center', marginBottom: 4 }}>
          {block.title}
        </div>
      )}
      {renderSvg()}
    </div>
  );
};
