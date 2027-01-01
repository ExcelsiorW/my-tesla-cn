import { expect, test } from "bun:test";
import { insightPage } from "./responses";

test("battery chart options reject malformed choices and unsafe chart data", () => {
  const axes = ["date", "distance"].map((id) => ({ id, label: id }));
  const temperatures = ["all", "cold", "warm", "unknown"].map((id) => ({
    id,
    label: id,
  }));
  const chartAxis = { domain: [0, 1], ticks: [{ value: 0, label: "0" }] };
  const chart = {
    title: "Capacity",
    locale: "en",
    x: chartAxis,
    left: chartAxis,
    right: null,
    series: [
      {
        key: "kwh",
        label: "Capacity",
        unit: "kWh",
        color: "chart1",
        kind: "area",
        axis: "left",
        digits: 1,
      },
    ],
    points: [
      { x: 0, label: "First", values: [60] },
      { x: 1, label: "Last", values: [59] },
    ],
  };
  const options = {
    kind: "chart-options",
    axisLabel: "Axis",
    temperatureLabel: "Temperature",
    axes,
    temperatures,
    charts: axes.flatMap((axis) =>
      temperatures.map((temperature) => ({
        axis: axis.id,
        temperature: temperature.id,
        chart,
      })),
    ),
    empty: "No records",
  };
  const page = (block: unknown) => ({
    title: "Battery",
    hero: [],
    sections: [{ panels: [{ blocks: [block] }] }],
  });
  expect(insightPage(page(options))).not.toBeNull();
  expect(
    insightPage(page({ ...options, axes: [axes[0], axes[0]] })),
  ).toBeNull();
  expect(
    insightPage(
      page({
        ...options,
        charts: [
          { ...options.charts[0], chart: { ...chart, left: null } },
          ...options.charts.slice(1),
        ],
      }),
    ),
  ).toBeNull();
  expect(
    insightPage(
      page({
        ...options,
        charts: [
          {
            ...options.charts[0],
            chart: {
              ...chart,
              points: [{ x: 0, label: "First", values: ["bad"] }],
            },
          },
          ...options.charts.slice(1),
        ],
      }),
    ),
  ).toBeNull();
});
