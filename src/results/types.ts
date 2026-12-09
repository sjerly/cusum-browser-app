import type { ProcessedCusumRecord } from "../core";

export interface ResultDisplayFilters {
  selected_areas: string[];
  selected_risk_groups: string[];
  selected_series: string[];
  series_with_active_alerts_only: boolean;
  start_date: string;
  end_date: string;
}

export interface ResultViewState {
  filters: ResultDisplayFilters;
  processed_page: number;
  processed_page_size: number;
  alert_page: number;
  alert_page_size: number;
  alerts_expanded: boolean;
  show_inactive_alerts: boolean;
  result_stale: boolean;
  export_message: string;
}

export interface SeriesOption {
  key: string;
  label: string;
  area: string;
  risk_group?: string;
}

export interface PaginatedRecords<T = ProcessedCusumRecord> {
  records: T[];
  page: number;
  page_size: number;
  total_records: number;
  total_pages: number;
  range_start: number;
  range_end: number;
}

export interface ChartPointMetadata {
  series: string;
  area: string;
  risk_group?: string;
  date: string;
  count: number;
  cusum: number;
  is_alert: boolean;
}

export interface CusumChartDataset {
  label: string;
  dataset_kind: "count" | "cusum" | "threshold";
  /** Links the count and CUSUM lines of one series. Absent on the threshold. */
  series_key?: string;
  data: (number | null)[];
  borderColor: string;
  backgroundColor: string;
  borderWidth: number;
  borderDash?: number[];
  fill?: boolean | "origin";
  order?: number;
  yAxisID: "cases" | "cusum";
  pointBackgroundColor: string | string[];
  pointBorderColor: string | string[];
  pointRadius: number | number[];
  pointHoverRadius: number | number[];
  tension: number;
  spanGaps: boolean;
  records?: (ChartPointMetadata | null)[];
  threshold_line?: boolean;
}

export interface CusumChartData {
  labels: string[];
  datasets: CusumChartDataset[];
  initial_baseline_bands: ChartInitialBaselineBand[];
}

export interface ChartInitialBaselineBand {
  start_index: number;
  end_index: number;
}

export type ExportResultType = "processed-results" | "filtered-results" | "alerts";
