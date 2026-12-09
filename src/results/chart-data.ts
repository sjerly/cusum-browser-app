import type { ProcessedCusumRecord } from "../core";
import {
  initialBaselinePeriodRecordKeys,
  isInitialBaselinePeriodRecord,
} from "./initial-baseline-period";
import { independentSeries, seriesKey } from "./result-selectors";
import type {
  ChartInitialBaselineBand,
  CusumChartData,
  CusumChartDataset,
} from "./types";

const SERIES_COLORS = [
  "#55308a",
  "#176b73",
  "#9b3a53",
  "#315f9f",
  "#8a5a00",
  "#287a3d",
  "#8c3d9e",
  "#7d4e24",
];

export function buildCusumChartData(
  records: ProcessedCusumRecord[],
  threshold: number,
  baselineWindow = 0,
  baselineReferenceRecords: ProcessedCusumRecord[] = records,
): CusumChartData {
  const labels = [...new Set(records.map((record) => record.date))].sort((left, right) => left.localeCompare(right));
  const baselineKeys = initialBaselinePeriodRecordKeys(baselineReferenceRecords, baselineWindow);
  const recordsBySeries = new Map<string, Map<string, ProcessedCusumRecord>>();
  for (const record of records) {
    const key = seriesKey(record);
    const dates = recordsBySeries.get(key) ?? new Map<string, ProcessedCusumRecord>();
    dates.set(record.date, record);
    recordsBySeries.set(key, dates);
  }

  const datasets: CusumChartDataset[] = independentSeries(records).flatMap((series, index) => {
    const color = SERIES_COLORS[index % SERIES_COLORS.length]!;
    const dates = recordsBySeries.get(series.key) ?? new Map<string, ProcessedCusumRecord>();
    const aligned = labels.map((date) => dates.get(date) ?? null);
    return [
      {
        label: `${series.label} — Disease count`,
        dataset_kind: "count",
        series_key: series.key,
        data: aligned.map((record) => record?.count ?? null),
        borderColor: colorWithAlpha(color, 0.52),
        backgroundColor: colorWithAlpha(color, 0.08),
        borderWidth: 1.25,
        fill: "origin",
        order: 3,
        yAxisID: "cases",
        pointBackgroundColor: color,
        pointBorderColor: color,
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.12,
        spanGaps: false,
      },
      {
        label: series.label,
        dataset_kind: "cusum",
        series_key: series.key,
        data: aligned.map((record) => record?.cusum ?? null),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2.25,
        fill: false,
        order: 2,
        yAxisID: "cusum",
        pointBackgroundColor: aligned.map((record) => record?.is_alert === true ? "#b42318" : color),
        pointBorderColor: aligned.map((record) => record?.is_alert === true ? "#ffffff" : color),
        pointRadius: aligned.map((record) => record?.is_alert === true ? 3.5 : 1),
        pointHoverRadius: aligned.map((record) => record?.is_alert === true ? 5 : 3),
        tension: 0,
        spanGaps: false,
        records: aligned.map((record) => record === null ? null : {
          series: series.label,
          area: record.area,
          ...(record.risk_group === undefined ? {} : { risk_group: record.risk_group }),
          date: record.date,
          count: record.count,
          cusum: record.cusum,
          is_alert: record.is_alert,
        }),
      },
    ];
  });

  if (labels.length > 0) {
    datasets.push({
      label: "Alert threshold",
      dataset_kind: "threshold",
      data: labels.map(() => threshold),
      borderColor: "#231a30",
      backgroundColor: "#231a30",
      borderWidth: 2,
      borderDash: [8, 6],
      fill: false,
      order: 1,
      yAxisID: "cusum",
      pointBackgroundColor: "#231a30",
      pointBorderColor: "#231a30",
      pointRadius: 0,
      pointHoverRadius: 0,
      tension: 0,
      spanGaps: true,
      threshold_line: true,
    });
  }

  return {
    labels,
    datasets,
    initial_baseline_bands: initialBaselineBands(records, labels, baselineKeys),
  };
}

function colorWithAlpha(hex: string, alpha: number): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function initialBaselineBands(
  records: ProcessedCusumRecord[],
  labels: string[],
  baselineKeys: ReadonlySet<string>,
): ChartInitialBaselineBand[] {
  const labelIndexes = new Map(labels.map((label, index) => [label, index]));
  const indexes = [...new Set(records.flatMap((record) => {
    if (!isInitialBaselinePeriodRecord(record, baselineKeys)) return [];
    const index = labelIndexes.get(record.date);
    return index === undefined ? [] : [index];
  }))].sort((left, right) => left - right);
  const bands: ChartInitialBaselineBand[] = [];
  for (const index of indexes) {
    const previous = bands.at(-1);
    if (previous !== undefined && index === previous.end_index + 1) {
      previous.end_index = index;
    } else {
      bands.push({ start_index: index, end_index: index });
    }
  }
  return bands;
}
