import { expect, test } from "bun:test";
import { commutePage } from "./responses";

test("checks commute rows, day ranges and owner-confirmed labels", () => {
  const data = {
    updated: "Today",
    weekdays: ["S", "M", "T", "W", "T", "F", "S"],
    routes: [{ id: 1, title: "Outbound" }],
    settings: { driveId: 1, reserve: 0, days: [0], variants: [] },
    drives: [],
    sections: [],
  };
  expect(commutePage(data)).toEqual(data);
  const section = {
    kind: "roundTrips" as const,
    title: "Trips",
    note: "",
    rows: [],
  };
  const report = {
    ...data,
    sampleNote: "Only valid data is shown.",
    comparison: { days: 42, label: "Last 42 days", primaryCount: 1 },
    sections: [section],
  };
  expect(commutePage(report)).toEqual(report);
  for (const invalid of [
    { days: 0 },
    { days: 1000 },
    { days: 1.5 },
    { label: 3 },
    { primaryCount: 0 },
    { primaryCount: 2 },
    { primaryCount: 0.3 },
  ]) {
    expect(
      commutePage({
        ...report,
        comparison: { ...report.comparison, ...invalid },
      }),
    ).toBeNull();
  }
  expect(
    commutePage({
      ...report,
      sections: [],
      comparison: { ...report.comparison, primaryCount: 0 },
    }),
  ).not.toBeNull();
  expect(commutePage({ ...report, sampleNote: 5 })).toBeNull();
  expect(
    commutePage({ ...report, sections: [{ ...section, kind: "other" }] }),
  ).toBeNull();
  expect(
    commutePage({
      ...data,
      sections: [{ title: "A", note: "", rows: [null] }],
    }),
  ).toBeNull();
  expect(
    commutePage({ ...data, settings: { ...data.settings, days: [7] } }),
  ).toBeNull();
  expect(
    commutePage({
      ...data,
      settings: { ...data.settings, variants: [{ id: 2, route: "C" }] },
    }),
  ).toBeNull();
});
