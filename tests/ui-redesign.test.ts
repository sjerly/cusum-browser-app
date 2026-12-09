// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { identifyAlertEpisodes } from "../src/core";
import type { AnalysisResult, ProcessedCusumRecord } from "../src/core";
import {
  DEFAULT_DISEASE_PRESET,
  DISEASE_PRESETS,
} from "../src/config";
import type { FileParsingResult } from "../src/import";
import { createWorkflowApp } from "../src/ui/workflow-app";

function parsed(withRiskGroup = false): FileParsingResult {
  const columns = withRiskGroup
    ? ["area", "date", "count", "strata"]
    : ["area", "date", "count"];
  const rows = withRiskGroup
    ? [{ area: "Area A", date: "2024-01-01", count: "1", strata: "Group 1" }]
    : [{ area: "Area A", date: "2024-01-01", count: "1" }];
  return {
    success: true,
    metadata: {
      filename: "synthetic.csv",
      extension: "csv",
      mime_type: "text/csv",
      size_bytes: 50,
      parsed_row_count: rows.length,
      columns,
    },
    table: { columns, rows },
    issues: [],
  };
}

function setup(
  analysisResult: AnalysisResult = completedResult([]),
  withRiskGroup = false,
) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.querySelector<HTMLElement>("#app")!;
  const analyze = vi.fn(() => analysisResult);
  const controller = createWorkflowApp(root, {
    importFile: vi.fn(async () => parsed(withRiskGroup)),
    analyze,
    chart: { render: vi.fn(), clear: vi.fn() },
    download: vi.fn(() => "neutral.csv"),
  });
  return { root, controller, analyze };
}

describe("compact workflow redesign", () => {
  it("uses a compact header containing only the approved title and Help", () => {
    const { root } = setup();
    const header = root.querySelector<HTMLElement>("#application-header")!;
    expect(header.querySelector("h1")?.textContent).toBe("CUSUM-Based Early Detection Tool");
    expect(header.querySelectorAll("button")).toHaveLength(1);
    expect(header.querySelector("button")?.textContent).toBe("Help");
    expect(header.querySelector("p")).toBeNull();
    expect(header.textContent).not.toContain("Browser-local surveillance analysis");
    expect(header.textContent).not.toContain("uploaded to a server");
  });

  it("uses unnumbered vertical workflow headings", async () => {
    const { root, controller } = setup();
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const headings = [...root.querySelectorAll("main h2")].map((heading) => heading.textContent);
    expect(headings).toEqual(["Upload data", "File validation", "Analysis settings", "Results"]);
    expect(root.querySelectorAll(".step-label")).toHaveLength(0);
    expect(root.querySelector("main")?.textContent).not.toMatch(/\bStep [1-4]\b/);
    expect(root.querySelector("#privacy-note")?.textContent).toBe("Processed locally in your browser.");
    expect(root.querySelector("#upload-heading")?.parentElement?.textContent).toContain(
      "Select data file for analysis. For instructions, see Help.",
    );
  });

  it("opens the existing Help dialog from the upload instructions", () => {
    const { root } = setup();
    root.querySelector<HTMLButtonElement>("#upload-help-link")!.click();
    expect(root.querySelector<HTMLElement>("#help-overlay")?.hidden).toBe(false);
  });

  it("shows the canonical strata name for a legacy compatibility header", async () => {
    const legacy = parsed(true);
    if (!legacy.success) throw new Error("Expected parsed fixture");
    legacy.metadata.columns = ["area", "date", "count", "risk_group"];
    legacy.table.columns = ["area", "date", "count", "risk_group"];
    legacy.table.rows = [{ area: "Area A", date: "2024-01-01", count: "1", risk_group: "Group 1" }];
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.querySelector<HTMLElement>("#app")!;
    const controller = createWorkflowApp(root, {
      importFile: vi.fn(async () => legacy),
      analyze: vi.fn(() => completedResult([])),
      chart: { render: vi.fn(), clear: vi.fn() },
      download: vi.fn(() => "neutral.csv"),
    });
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    const summary = root.querySelector("#file-summary")?.textContent ?? "";
    expect(summary).toContain("Detected columnsarea, date, count, strata");
    expect(summary).not.toContain("risk_group");
  });

  it("offers the existing synthetic samples in a compact download dialog", () => {
    const { root } = setup();
    const open = root.querySelector<HTMLButtonElement>("#open-sample-data")!;
    const overlay = root.querySelector<HTMLElement>("#sample-data-overlay")!;
    expect(open.textContent).toBe("Download Sample Data");
    open.click();
    expect(overlay.hidden).toBe(false);
    expect(document.activeElement).toBe(root.querySelector("#close-sample-data"));
    const links = [...root.querySelectorAll<HTMLAnchorElement>(".sample-download-link")];
    expect(links.map((link) => link.textContent)).toEqual([
      "Basic monthly example",
      "Daily example",
      "Five-year daily example",
      "Stratified monthly example",
      "XLSX monthly example",
    ]);
    expect(links.map((link) => link.getAttribute("download"))).toEqual([
      "basic-example.csv",
      "daily-example.csv",
      "five-year-daily-example.csv",
      "stratified-monthly-example.csv",
      "synthetic-example.xlsx",
    ]);
    expect(links.every((link) => link.href.includes("/sample-data/"))).toBe(true);
    root.querySelector<HTMLButtonElement>("#close-sample-data")!.click();
    expect(overlay.hidden).toBe(true);
    expect(document.activeElement).toBe(open);
  });

  it("defines the dark-purple theme as reusable custom properties", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toContain("--purple-950: #24123d");
    expect(css).toContain("--purple-700: #55308a");
    expect(css).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(css).toContain("@media (max-width: 38rem)");
  });
});

describe("disease preset behavior", () => {
  it("configures only Default (HIV) and Custom, with the exact default values", () => {
    const { root, controller } = setup();
    const select = root.querySelector<HTMLSelectElement>("#disease-preset")!;
    expect(DISEASE_PRESETS).toHaveLength(1);
    expect([...select.options].map((option) => option.textContent)).toEqual(["Default (HIV)", "Custom"]);
    expect(select.value).toBe("hiv");
    expect(controller.getState().disease_preset).toBe("hiv");
    expect(DEFAULT_DISEASE_PRESET).toEqual({
      id: "hiv",
      label: "Default (HIV)",
      options: {
        analysis_interval: "monthly",
        smoothing_window: 3,
        baseline_window: 36,
        k: 0.1,
        threshold: 4,
        group_by_risk_group: false,
      },
    });
  });

  it("uses Custom only while preset-controlled values differ from Default (HIV)", async () => {
    const { root, controller, analyze } = setup();
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    const threshold = root.querySelector<HTMLInputElement>("#threshold")!;
    threshold.value = "5";
    threshold.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLSelectElement>("#disease-preset")?.value).toBe("custom");
    expect(controller.getState().options.threshold).toBe(5);
    expect(analyze).not.toHaveBeenCalled();
    threshold.value = "4";
    threshold.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLSelectElement>("#disease-preset")?.value).toBe("hiv");
    expect(controller.getState().disease_preset).toBe("hiv");
  });

  it("keeps current values when Custom is selected and reapplies exact HIV values", async () => {
    const { root, controller, analyze } = setup();
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    const threshold = root.querySelector<HTMLInputElement>("#threshold")!;
    threshold.value = "5";
    threshold.dispatchEvent(new Event("change", { bubbles: true }));
    const preset = root.querySelector<HTMLSelectElement>("#disease-preset")!;
    preset.value = "custom";
    preset.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().options.threshold).toBe(5);
    preset.value = "hiv";
    preset.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().options).toEqual(DEFAULT_DISEASE_PRESET.options);
    expect(analyze).not.toHaveBeenCalled();
  });

  it("marks results stale on preset changes and Restore Defaults preserves the file", async () => {
    const { root, controller, analyze } = setup();
    await controller.selectFile(new File(["synthetic"], "selected.csv"));
    controller.runAnalysis();
    const threshold = root.querySelector<HTMLInputElement>("#threshold")!;
    threshold.value = "5";
    threshold.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().disease_preset).toBe("custom");
    root.querySelector<HTMLButtonElement>("#restore-defaults")!.click();
    expect(controller.getState().disease_preset).toBe("hiv");
    expect(controller.getState().options).toEqual(DEFAULT_DISEASE_PRESET.options);
    expect(controller.getState().file?.name).toBe("selected.csv");
    expect(controller.getState().result_view.result_stale).toBe(true);
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("keeps Default (HIV) selected when stratification changes", async () => {
    const { root, controller } = setup(completedResult([]), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    expect(controller.getState().options.group_by_risk_group).toBe(true);
    expect(controller.getState().disease_preset).toBe("hiv");
    controller.runAnalysis();
    const grouping = root.querySelector<HTMLInputElement>("#group-risk")!;
    grouping.checked = false;
    grouping.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().disease_preset).toBe("hiv");
    expect(controller.getState().options.group_by_risk_group).toBe(false);
    expect(controller.getState().result_view.result_stale).toBe(true);
    grouping.checked = true;
    grouping.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().disease_preset).toBe("hiv");
    expect(controller.getState().options.group_by_risk_group).toBe(true);
  });

  it("keeps Custom selected when stratification changes after a parameter edit", async () => {
    const { root, controller } = setup(completedResult([]), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    const threshold = root.querySelector<HTMLInputElement>("#threshold")!;
    threshold.value = "5";
    threshold.dispatchEvent(new Event("change", { bubbles: true }));
    const grouping = root.querySelector<HTMLInputElement>("#group-risk")!;
    grouping.checked = true;
    grouping.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().disease_preset).toBe("custom");
    expect(controller.getState().options.group_by_risk_group).toBe(true);
  });
});

describe("Results, alerts, and Help", () => {
  it("distinguishes Areas from Displayed Series with concise contextual guidance", async () => {
    const records = [
      { ...record(1, false, "Group 1"), area: "Area A", date: "2024-01-01" },
      { ...record(2, false, "Group 2"), area: "Area A", date: "2024-01-01" },
      { ...record(3, false, "Group 1"), area: "Area B", date: "2024-01-01" },
    ];
    const { root, controller } = setup(completedResult(records), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelector("#area-filter")?.parentElement?.textContent).toContain("Areas");
    expect(root.querySelector("#area-filter")?.nextElementSibling?.textContent).toContain(
      "Filter by geographic or surveillance unit.",
    );
    expect(root.querySelector("#series-filter")?.parentElement?.textContent).toContain(
      "Displayed Series",
    );
    expect(root.querySelector<HTMLElement>("#series-filter-control")?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>("#risk-filter-control")?.hidden).toBe(false);
    expect(root.querySelector("#series-filter-help")?.textContent).toBe(
      "Select individual plotted series. Each series represents an Area–Strata combination.",
    );
    expect(checkboxLabels(root, "#area-filter"))
      .toEqual(["Area A", "Area B"]);
    expect(checkboxLabels(root, "#series-filter"))
      .toEqual(["Area A — Group 1", "Area A — Group 2", "Area B — Group 1"]);
  });

  it("uses Areas for the first 20 non-stratified series and hides the redundant series selector", async () => {
    const records = Array.from({ length: 25 }, (_, index) => ({
      ...record(1, false),
      area: `Area ${String(index + 1).padStart(2, "0")}`,
      date: "2024-01-01",
    }));
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelectorAll("#area-filter input[type=checkbox]")).toHaveLength(25);
    expect(checkedCheckboxLabels(root, "#area-filter")).toEqual(
      Array.from({ length: 20 }, (_, index) => `Area ${String(index + 1).padStart(2, "0")}`),
    );
    expect(root.querySelector<HTMLElement>("#series-filter-control")?.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>("#risk-filter-control")?.hidden).toBe(true);
    expect(root.querySelector("#area-default-help")?.textContent).toBe(
      "The first 20 of 25 Areas are selected by default; all remain available here.",
    );
    expect(root.querySelector("#chart-summary")?.textContent).toContain("20 displayed series");
  });

  it("groups date filters on one row and limits both controls to processed dates", async () => {
    const records = [
      { ...record(1, false), area: "Area A", date: "2024-03-01" },
      { ...record(2, false), area: "Area A", date: "2024-01-01" },
      { ...record(3, false), area: "Area B", date: "2024-02-01" },
      { ...record(4, false), area: "Area B", date: "2024-03-01" },
    ];
    const { root, controller, analyze } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();

    const dateRange = root.querySelector<HTMLElement>(".date-range-filter")!;
    const start = root.querySelector<HTMLSelectElement>("#start-date-filter")!;
    const end = root.querySelector<HTMLSelectElement>("#end-date-filter")!;
    const dates = ["2024-01-01", "2024-02-01", "2024-03-01"];
    expect(dateRange.contains(start)).toBe(true);
    expect(dateRange.contains(end)).toBe(true);
    expect([...start.options].map((option) => option.value)).toEqual(dates);
    expect([...end.options].map((option) => option.value)).toEqual(dates);
    expect(start.value).toBe("2024-01-01");
    expect(end.value).toBe("2024-03-01");

    start.value = "2024-03-01";
    start.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().result_view.filters).toMatchObject({
      start_date: "2024-03-01",
      end_date: "2024-03-01",
    });
    expect([...end.options].filter((option) => option.disabled).map((option) => option.value))
      .toEqual(["2024-01-01", "2024-02-01"]);

    end.value = "2024-01-01";
    end.dispatchEvent(new Event("change", { bubbles: true }));
    expect(controller.getState().result_view.filters).toMatchObject({
      start_date: "2024-01-01",
      end_date: "2024-01-01",
    });
    expect(analyze).toHaveBeenCalledOnce();

    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toMatch(/\.date-range-filter\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*grid-template-columns:\s*repeat\(2,/s);
  });

  it("shows CUSUM values to two decimals without changing analytical precision", async () => {
    const preciseCusum = 19.079492;
    const records = [{
      ...record(1, true),
      area: "Area A",
      date: "2024-01-01",
      cusum: preciseCusum,
    }];
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();

    const metrics = [...root.querySelectorAll<HTMLElement>("#analysis-summary > div")];
    const maximum = metrics.find((metric) => metric.querySelector("dt")?.textContent === "Maximum CUSUM")!;
    expect(maximum.querySelector("dd")?.textContent).toBe("19.08");
    expect(root.querySelector("#chart-summary")?.textContent).toContain("highest displayed CUSUM 19.08");
    const headers = [...root.querySelectorAll("#processed-table-container thead th")]
      .map((header) => header.textContent);
    const cusumIndex = headers.indexOf("CUSUM");
    const cells = root.querySelectorAll("#processed-table-container tbody tr:first-child td");
    expect(cells[cusumIndex]?.textContent).toBe("19.08");
    const result = controller.getState().analysis_result;
    expect(result?.success === true ? result.records[0]?.cusum : null).toBe(preciseCusum);
  });

  it("supports Select all and Clear all for the non-stratified Areas checklist", async () => {
    const records = ["Area A", "Area B", "Area C"].map((area, index) => ({
      ...record(index + 1, false),
      area,
      date: "2024-01-01",
    }));
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(checkedCheckboxLabels(root, "#area-filter")).toEqual(["Area A", "Area B", "Area C"]);
    root.querySelector<HTMLButtonElement>("#area-clear-all")!.click();
    expect(controller.getState().result_view.filters.selected_areas).toEqual([]);
    expect(checkedCheckboxLabels(root, "#area-filter")).toEqual([]);
    expect(root.querySelector<HTMLElement>("#chart-empty")?.hidden).toBe(false);
    root.querySelector<HTMLButtonElement>("#area-select-all")!.click();
    expect(controller.getState().result_view.filters.selected_areas).toEqual(["Area A", "Area B", "Area C"]);
    expect(checkedCheckboxLabels(root, "#area-filter")).toEqual(["Area A", "Area B", "Area C"]);
  });

  it("shows the first 20 stratified series as checked and keeps the remaining checkboxes available", async () => {
    const records = Array.from({ length: 25 }, (_, index) => ({
      ...record(1, false, `Group ${String(index + 1).padStart(2, "0")}`),
      area: "Area A",
      date: "2024-01-01",
    }));
    const { root, controller } = setup(completedResult(records), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelectorAll("#series-filter input[type=checkbox]")).toHaveLength(25);
    expect(checkedCheckboxLabels(root, "#series-filter")).toEqual(
      Array.from({ length: 20 }, (_, index) => `Area A — Group ${String(index + 1).padStart(2, "0")}`),
    );
  });

  it("supports series checklist actions and preserves individual series choices across Area changes", async () => {
    const records = [
      { ...record(1, false, "Group 1"), area: "Area A", date: "2024-01-01" },
      { ...record(2, false, "Group 2"), area: "Area A", date: "2024-01-01" },
      { ...record(3, false, "Group 1"), area: "Area B", date: "2024-01-01" },
    ];
    const { root, controller } = setup(completedResult(records), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const selectedAreas = [...controller.getState().result_view.filters.selected_areas];
    const initiallySelectedSeries = [...controller.getState().result_view.filters.selected_series];
    expect(checkedCheckboxLabels(root, "#risk-filter")).toEqual(["Group 1", "Group 2"]);
    root.querySelector<HTMLButtonElement>("#risk-clear-all")!.click();
    expect(controller.getState().result_view.filters.selected_risk_groups).toEqual([]);
    expect(controller.getState().result_view.filters.selected_areas).toEqual(selectedAreas);
    expect(controller.getState().result_view.filters.selected_series).toEqual(initiallySelectedSeries);
    expect(checkedCheckboxLabels(root, "#risk-filter")).toEqual([]);
    expect(root.querySelector<HTMLElement>("#chart-empty")?.hidden).toBe(false);
    root.querySelector<HTMLButtonElement>("#risk-select-all")!.click();
    expect(controller.getState().result_view.filters.selected_risk_groups).toEqual(["Group 1", "Group 2"]);
    expect(checkedCheckboxLabels(root, "#risk-filter")).toEqual(["Group 1", "Group 2"]);

    root.querySelector<HTMLButtonElement>("#series-clear-all")!.click();
    expect(controller.getState().result_view.filters.selected_series).toEqual([]);
    expect(checkedCheckboxLabels(root, "#series-filter")).toEqual([]);
    root.querySelector<HTMLButtonElement>("#series-select-all")!.click();
    expect(checkedCheckboxLabels(root, "#series-filter")).toEqual([
      "Area A — Group 1",
      "Area A — Group 2",
      "Area B — Group 1",
    ]);

    setCheckboxSelection(root, "#series-filter", ["Area A — Group 1", "Area B — Group 1"]);
    const selectedSeries = [...controller.getState().result_view.filters.selected_series];
    setCheckboxSelection(root, "#area-filter", ["Area B"]);
    expect(controller.getState().result_view.filters.selected_series).toEqual(selectedSeries);
    expect(checkedCheckboxLabels(root, "#series-filter")).toEqual([
      "Area A — Group 1",
      "Area B — Group 1",
    ]);
    root.querySelector<HTMLButtonElement>("#area-select-all")!.click();
    expect(controller.getState().result_view.filters.selected_series).toEqual(selectedSeries);
    expect(root.querySelector("#chart-summary")?.textContent).toContain("2 displayed series");
  });

  it("uses labeled native checkboxes inside bounded scrollable filter lists", async () => {
    const records = [
      { ...record(1, false, "Group 1"), area: "Area A", date: "2024-01-01" },
      { ...record(2, false, "Group 2"), area: "Area A", date: "2024-01-01" },
    ];
    const { root, controller } = setup(completedResult(records), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    for (const list of root.querySelectorAll<HTMLElement>(".checkbox-option-list")) {
      for (const input of list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
        expect(input.closest("label")?.querySelector("span")?.textContent).not.toBe("");
      }
    }
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toContain(".checkbox-option-list");
    expect(css).toContain("max-height: 9rem");
    expect(css).toContain("overflow-y: auto");
  });

  it("rebuilds filter visibility and selection when switching between stratified and non-stratified datasets", async () => {
    const stratifiedResult = completedResult([
      { ...record(1, false, "Group 1"), area: "Area A", date: "2024-01-01" },
      { ...record(2, false, "Group 2"), area: "Area A", date: "2024-01-01" },
    ]);
    const nonStratifiedResult = completedResult([
      { ...record(1, false), area: "Area B", date: "2024-01-01" },
      { ...record(2, false), area: "Area C", date: "2024-01-01" },
    ]);
    const nextStratifiedResult = completedResult([
      { ...record(1, false, "Group 3"), area: "Area D", date: "2024-01-01" },
      { ...record(2, false, "Group 4"), area: "Area D", date: "2024-01-01" },
    ]);
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.querySelector<HTMLElement>("#app")!;
    const importFile = vi.fn()
      .mockResolvedValueOnce(parsed(true))
      .mockResolvedValueOnce(parsed(false))
      .mockResolvedValueOnce(parsed(true));
    const analyze = vi.fn()
      .mockReturnValueOnce(stratifiedResult)
      .mockReturnValueOnce(nonStratifiedResult)
      .mockReturnValueOnce(nextStratifiedResult);
    const controller = createWorkflowApp(root, {
      importFile,
      analyze,
      chart: { render: vi.fn(), clear: vi.fn() },
      download: vi.fn(() => "neutral.csv"),
    });

    await controller.selectFile(new File(["stratified"], "stratified.csv"));
    controller.runAnalysis();
    expect(root.querySelector<HTMLElement>("#series-filter-control")?.hidden).toBe(false);
    expect(controller.getState().result_view.filters.selected_series).toHaveLength(2);

    await controller.selectFile(new File(["areas"], "areas.csv"));
    controller.runAnalysis();
    expect(root.querySelector<HTMLElement>("#series-filter-control")?.hidden).toBe(true);
    expect(controller.getState().result_view.filters.selected_series).toEqual([]);
    expect(controller.getState().result_view.filters.selected_areas).toEqual(["Area B", "Area C"]);
    expect(checkboxLabels(root, "#area-filter"))
      .toEqual(["Area B", "Area C"]);

    await controller.selectFile(new File(["stratified-again"], "stratified-again.csv"));
    controller.runAnalysis();
    expect(root.querySelector<HTMLElement>("#series-filter-control")?.hidden).toBe(false);
    expect(controller.getState().result_view.filters.selected_areas).toEqual(["Area D"]);
    expect(checkedCheckboxLabels(root, "#series-filter")).toEqual([
      "Area D — Group 3",
      "Area D — Group 4",
    ]);
  });

  it("adds active-alert series to the current selection", async () => {
    const records = [
      { ...record(1, false), area: "Area A", date: "2024-01-01" },
      { ...record(2, true), area: "Area A", date: "2024-02-01" },
      { ...record(3, false), area: "Area B", date: "2024-01-01" },
      { ...record(4, false), area: "Area B", date: "2024-02-01" },
    ];
    const { root, controller, analyze } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    setCheckboxSelection(root, "#area-filter", ["Area B"]);
    root.querySelector<HTMLButtonElement>("#add-active-alerts")!.click();
    expect(checkedCheckboxLabels(root, "#area-filter")).toEqual(["Area A", "Area B"]);
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("starts county data empty and plots only the active-alert counties on request", async () => {
    const records = [
      { ...record(1, true), area: "06037", date: "2024-01-01" },
      { ...record(2, false), area: "06059", date: "2024-01-01" },
    ];
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelector("#filter-result-summary")?.textContent).toContain("0 series currently plotted");
    root.querySelector<HTMLButtonElement>("#add-active-alerts")!.click();
    expect(root.querySelector("#filter-result-summary")?.textContent).toContain("1 series currently plotted");
    expect(root.querySelector('[data-id="06037"]')?.getAttribute("aria-pressed")).toBe("true");
    root.querySelector('[data-id="06037"]')!.dispatchEvent(new MouseEvent("click"));
    expect(root.querySelector("#filter-result-summary")?.textContent).toContain("0 series currently plotted");
  });

  it("disables the active-alerts button when nothing is in alert", async () => {
    const { root, controller } = setup(completedResult([record(1, false)]));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelector<HTMLButtonElement>("#add-active-alerts")!.disabled).toBe(true);
  });

  it("shows four approved KPI cards without duplicated settings", async () => {
    const records = [
      { ...record(1, true), area: "Area A", date: "2024-01-01" },
      { ...record(2, true), area: "Area A", date: "2024-02-01" },
    ];
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    expect(root.querySelectorAll("#analysis-summary > div")).toHaveLength(4);
    expect(root.querySelector("#analysis-summary")?.textContent).not.toContain("Independent series");
    expect(root.textContent).not.toContain("Active analytical settings");
    expect(root.querySelector("#active-settings")).toBeNull();
    expect(root.querySelector("#analysis-summary")?.textContent).toContain("Alerts1");
  });

  it("uses a compact no-alert state without rendering a table", async () => {
    const { root, controller } = setup(completedResult([record(1, false)]));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const alerts = root.querySelector<HTMLElement>("#alert-table-container")!;
    expect(alerts.querySelector(".alert-summary")?.textContent).toBe(
      "Total alert episodes0Currently active0Inactive0Series with alerts0",
    );
    expect(alerts.textContent).toContain("No alert episodes match the current display filters.");
    expect(alerts.querySelector("table")).toBeNull();
  });

  it("summarizes active alert episodes, previews five, and expands and collapses", async () => {
    const records = Array.from({ length: 6 }, (_, index) => [
      { ...record(1, false, "Group 1"), area: `Area ${index + 1}`, date: "2024-01-01" },
      { ...record(2, true, "Group 1"), area: `Area ${index + 1}`, date: "2024-02-01" },
    ]).flat();
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const container = root.querySelector<HTMLElement>("#alert-table-container")!;
    expect(container.querySelector(".alert-summary")?.textContent).toBe(
      "Total alert episodes6Currently active6Inactive0Series with alerts6",
    );
    expect(container.querySelectorAll("tbody tr")).toHaveLength(5);
    expect([...container.querySelectorAll("thead th")].map((header) => header.textContent)).toEqual([
      "Area",
      "Strata",
      "Start Date",
      "End Date",
      "Periods",
      "Total Cases",
    ]);
    const showAll = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.startsWith("Show all alert episodes"))!;
    showAll.click();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(6);
    const collapse = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Collapse alert episodes")!;
    collapse.click();
    expect(container.querySelectorAll("tbody tr")).toHaveLength(5);
  });

  it("hides inactive episodes by default and reveals them without rerunning analysis", async () => {
    const records = [
      { ...record(1, false), area: "Area A", date: "2024-01-01", count: 1 },
      { ...record(2, true), area: "Area A", date: "2024-02-01", count: 2 },
      { ...record(3, false), area: "Area A", date: "2024-03-01", count: 3 },
      { ...record(4, true), area: "Area A", date: "2024-04-01", count: 4 },
    ];
    const { root, controller, analyze } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const container = root.querySelector<HTMLElement>("#alert-table-container")!;
    const completeSummary = "Total alert episodes2Currently active1Inactive1Series with alerts1";
    expect(container.querySelector(".alert-summary")?.textContent).toBe(completeSummary);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect([...container.querySelectorAll("tbody td")].map((cell) => cell.textContent)).toEqual([
      "Area A", "—", "2024-04-01", "2024-04-01", "1", "4",
    ]);
    const showInactive = container.querySelector<HTMLInputElement>(".alert-history-toggle input")!;
    expect(showInactive.checked).toBe(false);
    showInactive.checked = true;
    showInactive.dispatchEvent(new Event("change", { bubbles: true }));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(container.querySelector(".alert-summary")?.textContent).toBe(completeSummary);
    expect(controller.getState().result_view.show_inactive_alerts).toBe(true);
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("keeps the complete alert dashboard visible when every episode is inactive", async () => {
    const records = [
      { ...record(1, false), area: "Area A", date: "2024-01-01" },
      { ...record(2, true), area: "Area A", date: "2024-02-01" },
      { ...record(3, false), area: "Area A", date: "2024-03-01" },
    ];
    const { root, controller } = setup(completedResult(records));
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const container = root.querySelector<HTMLElement>("#alert-table-container")!;
    expect(container.querySelector(".alert-summary")?.textContent).toBe(
      "Total alert episodes1Currently active0Inactive1Series with alerts1",
    );
    expect(container.querySelector("table")).toBeNull();
    const showInactive = container.querySelector<HTMLInputElement>(".alert-history-toggle input")!;
    showInactive.checked = true;
    showInactive.dispatchEvent(new Event("change", { bubbles: true }));
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(container.querySelector(".alert-summary")?.textContent).toBe(
      "Total alert episodes1Currently active0Inactive1Series with alerts1",
    );
  });

  it("summarizes unique stratified series across all areas independently of display filters", async () => {
    const records = [
      { ...record(1, true, "Group 1"), area: "Area A", date: "2024-01-01" },
      { ...record(2, true, "Group 2"), area: "Area A", date: "2024-01-01" },
      { ...record(3, true, "Group 1"), area: "Area B", date: "2024-01-01" },
    ];
    const { root, controller, analyze } = setup(completedResult(records), true);
    await controller.selectFile(new File(["synthetic"], "synthetic.csv"));
    controller.runAnalysis();
    const container = root.querySelector<HTMLElement>("#alert-table-container")!;
    const completeSummary = "Total alert episodes3Currently active3Inactive0Series with alerts3";
    expect(container.querySelector(".alert-summary")?.textContent).toBe(completeSummary);
    setCheckboxSelection(root, "#area-filter", ["Area A"]);
    setCheckboxSelection(root, "#risk-filter", ["Group 1"]);
    expect(container.querySelector(".alert-summary")?.textContent).toBe(completeSummary);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("opens and closes Help accessibly, handles Escape, and returns focus", () => {
    const { root } = setup();
    root.querySelector<HTMLButtonElement>("#get-started")!.click();
    const help = root.querySelector<HTMLButtonElement>("#help-button")!;
    const overlay = root.querySelector<HTMLElement>("#help-overlay")!;
    expect(overlay.hidden).toBe(true);
    expect(root.querySelector("main .help-panel")).toBeNull();
    help.click();
    expect(overlay.hidden).toBe(false);
    expect(document.body.classList.contains("help-open")).toBe(true);
    expect(document.activeElement).toBe(root.querySelector("#close-help"));
    expect(root.querySelectorAll(".sample-link")).toHaveLength(5);
    expect(root.querySelector("#help-dialog")?.textContent).toContain("About this tool");
    expect(root.querySelector("#help-dialog")?.textContent).toContain(
      "If you are unsure where to begin, use Default (HIV)",
    );
    expect(root.querySelector("#help-dialog")?.textContent).toContain(
      "one alert episode rather than 10 separate alerts",
    );
    expect(root.querySelector("#help-dialog")?.textContent).toContain("About CUSUM");
    const body = root.querySelector<HTMLElement>(".help-dialog-body")!;
    body.scrollTop = 200;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(overlay.hidden).toBe(true);
    expect(document.body.classList.contains("help-open")).toBe(false);
    expect(document.activeElement).toBe(help);
    help.click();
    expect(body.scrollTop).toBe(0);
    root.querySelector<HTMLButtonElement>("#close-help")!.click();
    expect(overlay.hidden).toBe(true);
    expect(document.activeElement).toBe(help);
  });

  it("provides unnumbered section navigation and collapsed troubleshooting disclosures", () => {
    const { root } = setup();
    const expectedSections = [
      ["About this tool", "#help-about"],
      ["Preparing and uploading data", "#help-uploading"],
      ["Presets and analysis settings", "#help-settings"],
      ["Initial baseline period", "#help-baseline"],
      ["Understanding the graph and alerts", "#help-graph"],
      ["Display filters", "#help-filters"],
      ["Exporting results", "#help-exporting"],
      ["Detailed results", "#help-detailed-results"],
      ["Privacy and security", "#help-privacy"],
      ["Troubleshooting", "#help-troubleshooting"],
      ["About CUSUM", "#help-about-cusum"],
      ["Contact information", "#help-contact"],
    ] as const;
    const navigation = root.querySelector<HTMLElement>(".help-section-nav")!;
    const links = [...navigation.querySelectorAll<HTMLAnchorElement>("a")];
    expect(navigation.getAttribute("aria-label")).toBe("Help sections");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual(expectedSections);
    links.forEach((link) => expect(root.querySelector(link.getAttribute("href")!)).not.toBeNull());
    expect(navigation.textContent).not.toContain("Contents");
    const headings = [...root.querySelectorAll(".help-dialog-body > section > h3")]
      .map((heading) => heading.textContent);
    expect(headings).toEqual(expectedSections.map(([heading]) => heading));
    expect(headings.every((heading) => !/^\d+\./.test(heading ?? ""))).toBe(true);

    const disclosures = [...root.querySelectorAll<HTMLDetailsElement>(".help-troubleshooting details")];
    expect(disclosures).toHaveLength(8);
    expect(disclosures.every((details) => !details.open)).toBe(true);
    disclosures[0]?.querySelector("summary")?.click();
    expect(disclosures[0]?.open).toBe(true);
    expect(disclosures.slice(1).every((details) => !details.open)).toBe(true);

    root.querySelector<HTMLButtonElement>("#help-button")!.click();
    const lastFocusable = root.querySelector<HTMLAnchorElement>('a[href="mailto:steven.erly@doh.wa.gov"]')!;
    lastFocusable.focus();
    lastFocusable.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(root.querySelector("#close-help"));
    root.querySelector<HTMLButtonElement>("#close-help")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(lastFocusable);
    root.querySelector<HTMLButtonElement>("#close-help")!.click();
  });

  it("keeps the requested examples, large desktop sizing, and narrow-screen override", () => {
    const { root } = setup();
    expect(root.querySelector('pre[aria-label="Basic CSV format"]')?.textContent).toBe(
      "area,date,count\nArea A,2024-01-01,5\nArea A,2024-02-01,7",
    );
    expect(root.querySelector('pre[aria-label="Stratified CSV format"]')?.textContent).toBe(
      "area,date,count,strata\nArea A,2024-01-01,5,Group 1\nArea A,2024-02-01,7,Group 1",
    );
    const helpText = root.querySelector("#help-dialog")?.textContent ?? "";
    expect(helpText.toLowerCase()).not.toMatch(/risk[_ ]groups?/);
    expect(helpText).not.toContain("HIV preset");
    expect(root.querySelector("#help-settings")?.textContent).toContain("Default (HIV)");
    expect(root.querySelector("#help-settings")?.textContent).toContain("Default: 4");
    expect(root.querySelectorAll("#help-settings .help-setting-default")).toHaveLength(4);
    expect(root.querySelector("#help-graph")?.textContent).toContain(
      "A continuous period where CUSUM remains above the alert threshold is counted as one alert episode.",
    );
    expect(root.querySelector<HTMLAnchorElement>('a[href="https://github.com/CDCgov/MicrobeTrace"]'))
      .not.toBeNull();
    expect(root.querySelector<HTMLAnchorElement>('a[href="https://github.com/tiffani-hao/cusum-browser-app"]'))
      .not.toBeNull();
    expect(root.querySelector<HTMLAnchorElement>('a[href="https://pubmed.ncbi.nlm.nih.gov/42156236/"]'))
      .not.toBeNull();
    expect(root.querySelector<HTMLAnchorElement>('a[href="mailto:steven.erly@doh.wa.gov"]')?.textContent)
      .toBe("steven.erly@doh.wa.gov");
    expect(root.querySelector<HTMLAnchorElement>('a[download="cusum-strata-example.csv"]')?.href)
      .toContain("/sample-data/strata-example.csv");
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    expect(css).toContain("width: min(82vw, 82rem)");
    expect(css).toContain("height: min(88vh, 56rem)");
    expect(css).toContain("grid-template-rows: auto minmax(0, 1fr)");
    expect(css).toContain("height: 100vh");
    expect(css).toMatch(/\.help-dialog-body p,[\s\S]*\.help-dialog-body address \{[\s\S]*color: var\(--text-secondary\);[\s\S]*font-size: 0\.92rem;/);
  });
});

function completedResult(records: ProcessedCusumRecord[]): AnalysisResult {
  return {
    success: true,
    records,
    summary: {
      input_row_count: records.length,
      processed_row_count: records.length,
      independent_series_count: new Set(records.map((item) => item.area)).size,
      alert_count: identifyAlertEpisodes(records).length,
      maximum_cusum: records.length === 0 ? 0 : Math.max(...records.map((item) => item.cusum)),
      analysis_interval: "monthly",
      smoothing_window: 3,
      baseline_window: 36,
      k: 0.1,
      threshold: 3,
      areas_included: new Set(records.map((item) => item.area)).size,
      risk_groups_included: [...new Set(records.flatMap((item) => item.risk_group ?? []))],
      alerts_detected: identifyAlertEpisodes(records).length,
    },
  };
}

function record(index: number, isAlert: boolean, riskGroup?: string): ProcessedCusumRecord {
  return {
    area: index % 2 === 0 ? "Area B" : "Area A",
    ...(riskGroup === undefined ? {} : { risk_group: riskGroup }),
    date: `2024-${String(index).padStart(2, "0")}-01`,
    count: index,
    smoothed_count: index,
    baseline_mean: 1,
    baseline_std: 1,
    normalized_count: index - 1,
    cusum: isAlert ? 3 + index / 10 : 0,
    threshold: 3,
    is_alert: isAlert,
  };
}

function checkboxLabels(root: ParentNode, selector: string): string[] {
  return [...root.querySelectorAll<HTMLElement>(`${selector} .filter-checkbox-option span`)]
    .map((label) => label.textContent ?? "");
}

function checkedCheckboxLabels(root: ParentNode, selector: string): string[] {
  return [...root.querySelectorAll<HTMLInputElement>(`${selector} input[type="checkbox"]:checked`)]
    .map((input) => input.nextElementSibling?.textContent ?? "");
}

function setCheckboxSelection(root: ParentNode, selector: string, selectedLabels: string[]): void {
  const selected = new Set(selectedLabels);
  const inputs = [...root.querySelectorAll<HTMLInputElement>(`${selector} input[type="checkbox"]`)];
  inputs.forEach((input) => {
    input.checked = selected.has(input.nextElementSibling?.textContent ?? "");
  });
  inputs[0]?.dispatchEvent(new Event("change", { bubbles: true }));
}
