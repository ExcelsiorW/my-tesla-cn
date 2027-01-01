import { expect, test } from "bun:test";
import { briefingPage } from "./responses";

const card = {
  title: "日报",
  metrics: [{ label: "里程", value: "10 km", detail: null }],
  notes: ["今天"],
  warning: false,
};
const value = {
  title: "用车报告",
  period: "day" as const,
  dates: "2027-01-01",
  shareDates: "2027-01-01",
  days: [],
  previous: "2026-12-31",
  next: null,
  controls: {
    day: "日报",
    week: "周报",
    month: "月报",
    back: "上一期",
    forward: "下一期",
    latest: "本期",
    breakdown: "每日",
    reserve: "预留",
    share: "分享",
  },
  report: card,
  forecast: card,
  parking: null,
};

test("accepts only typed report controls, calendar links, labels and metric values", () => {
  expect(briefingPage(value)).toEqual(value);
  for (const bad of [
    { period: "year" },
    { days: [{ day: "../../../", share: 2 }] },
    { next: "//example.org" },
    { controls: {} },
    { report: { ...card, notes: [{}] } },
    { forecast: { ...card, metrics: [{ label: 2 }] } },
    { parking: {} },
  ]) {
    expect(briefingPage({ ...value, ...bad })).toBeNull();
  }
});
