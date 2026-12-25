import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Database,
  DollarSign,
  Download,
  FileSpreadsheet,
  Search,
  UploadCloud,
  X,
} from "lucide-react";
import { fetchSampleCsvFile, scoreBatchCsv } from "../api";
import type { BatchResponse, BatchScoredRow } from "../types";

type SortKey = "customerID" | "Contract" | "tenure" | "MonthlyCharges" | "churn_probability";
type SortDir = "ascending" | "descending";

interface Props {
  onInspectInPredictor?: (row: BatchScoredRow) => void;
}

export const BatchUploader: React.FC<Props> = ({ onInspectInPredictor }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedRow, setSelectedRow] = useState<BatchScoredRow | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [batchData, setBatchData] = useState<BatchResponse | null>(null);
  const [tierFilter, setTierFilter] = useState<"All" | "High" | "Medium" | "Low">("All");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("churn_probability");
  const [sortDir, setSortDir] = useState<SortDir>("descending");
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  // Fallback light-dismiss for browsers without native closedBy support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener("click", handleClick);
    return () => dialog.removeEventListener("click", handleClick);
  }, []);

  const openCustomerDetail = (row: BatchScoredRow) => {
    setSelectedRow(row);
    dialogRef.current?.showModal();
  };

  const closeCustomerDetail = () => {
    dialogRef.current?.close();
  };

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setLoading(true);
    setFileName(file.name);
    try {
      const resp = await scoreBatchCsv(file);
      setBatchData(resp);
      setTierFilter("All");
      setSortKey("churn_probability");
      setSortDir("descending");
      setStatusAnnouncement(
        `Scored ${resp.summary.row_count} customers. ${resp.summary.risk_tiers.High} High Risk accounts identified.`
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
      setBatchData(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSampleScore = async (rows?: number) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const sample = await fetchSampleCsvFile(rows);
      await processFile(sample);
    } catch (err) {
      setErrorMsg((err as Error).message);
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const toggleSort = (key: SortKey, label: string) => {
    const nextDir: SortDir =
      sortKey === key ? (sortDir === "ascending" ? "descending" : "ascending") : key === "churn_probability" ? "descending" : "ascending";
    setSortKey(key);
    setSortDir(nextDir);
    setStatusAnnouncement(`Sorted by ${label}, ${nextDir}`);
  };

  const collator = useMemo(() => new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }), []);

  const filteredAndSortedRows = useMemo<BatchScoredRow[]>(() => {
    if (!batchData) return [];
    const q = query.trim().toLowerCase();
    const filtered = batchData.scored_rows.filter((row) => {
      if (tierFilter !== "All" && row.risk_tier !== tierFilter) return false;
      if (q) {
        return (
          row.customerID.toLowerCase().includes(q) ||
          row.Contract.toLowerCase().includes(q) ||
          row.PaymentMethod.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const factor = sortDir === "ascending" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === "tenure" || sortKey === "MonthlyCharges" || sortKey === "churn_probability") {
        return factor * (a[sortKey] - b[sortKey]);
      }
      return factor * collator.compare(a[sortKey], b[sortKey]);
    });
  }, [batchData, tierFilter, query, sortKey, sortDir, collator]);

  const exportCsv = (highRiskOnly: boolean) => {
    if (!batchData) return;
    let csvText = batchData.csv_export;
    let downloadName = "customertech_all_scored.csv";

    if (highRiskOnly) {
      const highRows = batchData.scored_rows.filter((r) => r.risk_tier === "High");
      const header = "customerID,Contract,tenure,MonthlyCharges,TotalCharges,PaymentMethod,TechSupport,churn_probability_pct,churn_prediction,risk_tier,recommended_action";
      const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
      csvText = [
        header,
        ...highRows.map((r) =>
          [
            r.customerID,
            r.Contract,
            r.tenure,
            r.MonthlyCharges,
            r.TotalCharges,
            r.PaymentMethod,
            r.TechSupport,
            r.churn_probability_pct,
            r.churn_prediction,
            r.risk_tier,
            r.recommended_action,
          ]
            .map(escape)
            .join(",")
        ),
      ].join("\n");
      downloadName = "customertech_high_risk_accounts.csv";
    }

    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />;
    return sortDir === "ascending" ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#0F2942]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#0F2942]" aria-hidden="true" />
    );
  };

  const totalTierCount = batchData
    ? batchData.summary.risk_tiers.High +
      batchData.summary.risk_tiers.Medium +
      batchData.summary.risk_tiers.Low
    : 0;

  return (
    <div className="space-y-6 panel-enter">
      <div role="status" aria-live="polite" className="visually-hidden">
        {statusAnnouncement}
      </div>

      {/* Upload Dropzone */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F2942]">CSV Data Profiler &amp; Batch Scoring</h2>
            <p className="text-xs text-slate-500">
              Upload any customer CSV (with <code>Contract</code>, <code>tenure</code>, <code>MonthlyCharges</code>) to clean blank <code>TotalCharges</code>, profile quality, and export prioritized risk lists (FR-01, FR-05)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSampleScore(150)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Score 150-Row Sample
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSampleScore()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1a3f63] disabled:opacity-50 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Score Full 7,043 Dataset (TC-01)
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragActive ? "border-teal-500 bg-teal-50/50" : "border-slate-300 bg-slate-50"
          }`}
        >
          <UploadCloud className="h-9 w-9 text-slate-400" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-semibold text-slate-800">
            {loading ? "Parsing CSV & Running ML Inference..." : "Drag and drop a customer CSV file here"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Whitespace strings in <code>TotalCharges</code> are automatically coerced &amp; imputed before scoring
          </p>
          <input
            ref={fileInputRef}
            id="csv-upload-input"
            type="file"
            accept=".csv,text/csv"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void processFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] shadow-xs transition hover:bg-slate-100 cursor-pointer"
          >
            Browse CSV File
          </button>
          {fileName && !loading && (
            <p className="mt-2 text-xs text-teal-700 font-medium">Loaded file: {fileName}</p>
          )}
        </div>

        {errorMsg && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Profiling Summary + Proportional Risk Bar + Results Table */}
      {batchData && (
        <>
          <section aria-label="CSV Data Profiling Summary" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Rows Parsed</p>
              <p className="mt-1.5 text-2xl font-bold text-[#0F2942] tabular-nums">
                {batchData.summary.row_count.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Blank TotalCharges</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
                {batchData.summary.blank_total_charges_cleaned}
              </p>
              <p className="text-[10px] text-slate-500">Cleaned safely</p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Observed Churn</p>
              <p className="mt-1.5 text-2xl font-bold text-[#0F2942] tabular-nums">
                {batchData.summary.churn_distribution
                  ? `${batchData.summary.churn_distribution.churn_rate_pct}%`
                  : "N/A"}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-rose-700">High Risk (&gt;65%)</p>
              <p className="mt-1.5 text-2xl font-bold text-rose-700 tabular-nums">
                {batchData.summary.risk_tiers.High.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-amber-800">Medium Risk</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-800 tabular-nums">
                {batchData.summary.risk_tiers.Medium.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase text-teal-800">Low Risk (&lt;35%)</p>
              <p className="mt-1.5 text-2xl font-bold text-teal-800 tabular-nums">
                {batchData.summary.risk_tiers.Low.toLocaleString()}
              </p>
            </div>
          </section>

          {/* Proportional Risk Distribution Bar + MRR Callout */}
          {totalTierCount > 0 && (
            <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">Portfolio Risk Distribution</h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 tabular-nums">
                  <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                  High-Risk MRR at Stake: ${batchData.summary.high_risk_mrr.toLocaleString(undefined, { maximumFractionDigits: 0 })}/mo
                </span>
              </div>
              <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`High risk ${Math.round((batchData.summary.risk_tiers.High / totalTierCount) * 100)}%, Medium risk ${Math.round((batchData.summary.risk_tiers.Medium / totalTierCount) * 100)}%, Low risk ${Math.round((batchData.summary.risk_tiers.Low / totalTierCount) * 100)}%`}>
                <div
                  className="bg-rose-500 transition-all"
                  style={{ width: `${(batchData.summary.risk_tiers.High / totalTierCount) * 100}%` }}
                />
                <div
                  className="bg-amber-400 transition-all"
                  style={{ width: `${(batchData.summary.risk_tiers.Medium / totalTierCount) * 100}%` }}
                />
                <div
                  className="bg-teal-600 transition-all"
                  style={{ width: `${(batchData.summary.risk_tiers.Low / totalTierCount) * 100}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-5 text-xs text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" aria-hidden="true" />
                  High Risk: {((batchData.summary.risk_tiers.High / totalTierCount) * 100).toFixed(1)}% ({batchData.summary.risk_tiers.High.toLocaleString()})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
                  Medium Risk: {((batchData.summary.risk_tiers.Medium / totalTierCount) * 100).toFixed(1)}% ({batchData.summary.risk_tiers.Medium.toLocaleString()})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-teal-600" aria-hidden="true" />
                  Low Risk: {((batchData.summary.risk_tiers.Low / totalTierCount) * 100).toFixed(1)}% ({batchData.summary.risk_tiers.Low.toLocaleString()})
                </span>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(["All", "High", "Medium", "Low"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    aria-pressed={tierFilter === tier}
                    onClick={() => setTierFilter(tier)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      tierFilter === tier
                        ? "bg-[#0F2942] text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {tier === "All"
                      ? `All (${batchData.scored_rows.length})`
                      : `${tier} (${batchData.summary.risk_tiers[tier]})`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <search>
                  <label htmlFor="batch-search" className="visually-hidden">
                    Search scored customers
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input
                      id="batch-search"
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter ID, contract..."
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-800"
                    />
                  </div>
                </search>
                <button
                  type="button"
                  onClick={() => exportCsv(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export High-Risk CSV
                </button>
                <button
                  type="button"
                  onClick={() => exportCsv(false)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] transition hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export All
                </button>
              </div>
            </div>

            <p className="mb-2.5 text-xs text-slate-500">
              Click any account row or <strong>Inspect</strong> button to view its full retention playbook and launch a live What-If simulation.
            </p>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="batch-table-caption"
              className="responsive-table-wrapper rounded-lg border border-slate-200"
            >
              <table className="text-left text-xs">
                <caption id="batch-table-caption" className="sr-only">
                  Prioritized customer churn predictions sorted by risk score
                </caption>
                <thead className="bg-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" aria-sort={sortKey === "customerID" ? sortDir : undefined} className="p-0 border-b border-slate-200">
                      <button type="button" className="sort-th-btn" aria-description="Sortable" onClick={() => toggleSort("customerID", "Customer ID")}>
                        Customer ID {renderSortIcon("customerID")}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === "Contract" ? sortDir : undefined} className="p-0 border-b border-slate-200">
                      <button type="button" className="sort-th-btn" aria-description="Sortable" onClick={() => toggleSort("Contract", "Contract")}>
                        Contract {renderSortIcon("Contract")}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === "tenure" ? sortDir : undefined} className="p-0 border-b border-slate-200">
                      <button type="button" className="sort-th-btn" aria-description="Sortable" onClick={() => toggleSort("tenure", "Tenure")}>
                        Tenure {renderSortIcon("tenure")}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === "MonthlyCharges" ? sortDir : undefined} className="p-0 border-b border-slate-200">
                      <button type="button" className="sort-th-btn" aria-description="Sortable" onClick={() => toggleSort("MonthlyCharges", "Monthly Charges")}>
                        Monthly {renderSortIcon("MonthlyCharges")}
                      </button>
                    </th>
                    <th scope="col" aria-sort={sortKey === "churn_probability" ? sortDir : undefined} className="p-0 border-b border-slate-200">
                      <button type="button" className="sort-th-btn" aria-description="Sortable" onClick={() => toggleSort("churn_probability", "Churn Probability")}>
                        Churn Prob. {renderSortIcon("churn_probability")}
                      </button>
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold border-b border-slate-200">
                      Risk Tier
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold border-b border-slate-200">
                      Action Playbook
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold border-b border-slate-200 text-right">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredAndSortedRows.slice(0, 100).map((row) => (
                    <tr
                      key={row.customerID}
                      onClick={() => openCustomerDetail(row)}
                      className="cursor-pointer transition hover:bg-sky-50/60"
                    >
                      <th scope="row" className="bg-white px-3 py-2.5 font-semibold text-[#0F2942] whitespace-nowrap">
                        {row.customerID}
                      </th>
                      <td data-label="Contract" className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.Contract}
                      </td>
                      <td data-label="Tenure" className="px-3 py-2.5 text-slate-700 tabular-nums whitespace-nowrap">
                        {row.tenure} mo
                      </td>
                      <td data-label="Monthly" className="px-3 py-2.5 text-slate-700 tabular-nums whitespace-nowrap">
                        ${row.MonthlyCharges.toFixed(2)}
                      </td>
                      <td data-label="Churn Prob." className="px-3 py-2.5 font-bold text-[#0F2942] tabular-nums whitespace-nowrap">
                        {row.churn_probability_pct.toFixed(1)}%
                      </td>
                      <td data-label="Risk Tier" className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            row.risk_tier === "High"
                              ? "bg-rose-100 text-rose-700"
                              : row.risk_tier === "Medium"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-teal-100 text-teal-800"
                          }`}
                        >
                          {row.risk_label}
                        </span>
                      </td>
                      <td data-label="Action" className="px-3 py-2.5 text-slate-600 max-w-[230px] truncate" title={row.recommended_action}>
                        {row.recommended_action}
                      </td>
                      <td data-label="Details" className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCustomerDetail(row);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-100 cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredAndSortedRows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                        No accounts match your current filter criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredAndSortedRows.length > 100 && (
              <p className="mt-2.5 text-[11px] text-slate-500">
                Displaying top 100 of {filteredAndSortedRows.length} matching accounts. Use CSV Export for the full dataset.
              </p>
            )}
          </section>
        </>
      )}

      {/* Accessible Native Customer Detail Dialog */}
      <dialog
        ref={dialogRef}
        {...({ closedby: "any" } as Record<string, string>)}
        aria-labelledby="customer-dialog-title"
        className="customer-dialog"
      >
        {selectedRow && (
          <div className="p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h1 id="customer-dialog-title" className="text-lg font-bold text-[#0F2942]">
                  Account {selectedRow.customerID}
                </h1>
                <p className="text-xs text-slate-500">
                  Detailed Churn Assessment &amp; Retention Playbook
                </p>
              </div>
              <button
                type="button"
                aria-label="Close customer details"
                onClick={closeCustomerDetail}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Churn Probability</p>
                <p className="mt-1 text-lg font-bold text-[#0F2942] tabular-nums">
                  {selectedRow.churn_probability_pct.toFixed(1)}%
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Risk Tier</p>
                <p className="mt-1 text-sm font-bold text-[#0F2942]">{selectedRow.risk_label}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Contract</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">{selectedRow.Contract}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Tenure</p>
                <p className="mt-1 text-sm font-semibold text-slate-800 tabular-nums">{selectedRow.tenure} months</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Monthly Charges</p>
                <p className="mt-1 text-sm font-semibold text-slate-800 tabular-nums">${selectedRow.MonthlyCharges.toFixed(2)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Tech Support</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">{selectedRow.TechSupport}</p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Full Recommended Retention Playbook
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-900">
                {selectedRow.recommended_action}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={closeCustomerDetail}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              {onInspectInPredictor && (
                <button
                  type="button"
                  onClick={() => {
                    closeCustomerDetail();
                    onInspectInPredictor(selectedRow);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1a3f63] cursor-pointer"
                >
                  Simulate in Risk Predictor
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
