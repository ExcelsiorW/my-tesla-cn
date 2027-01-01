import {
  createExpression,
  validateStyleMin,
} from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, test } from "bun:test";
import type { SymbolLayerSpecification } from "maplibre-gl";
import { chineseMapName, isBasemapName } from "./map-labels";

const place: SymbolLayerSpecification = {
  id: "city",
  source: "basemap",
  "source-layer": "places",
  type: "symbol",
  layout: {
    "text-field": [
      "step",
      ["zoom"],
      ["coalesce", ["get", "name:en"], ["get", "name"]],
      13,
      ["get", "name"],
    ],
  },
};

describe("Chinese basemap labels", () => {
  test("selects vector names at any zoom and leaves other symbols alone", () => {
    expect(isBasemapName(place)).toBe(true);
    expect(
      isBasemapName({ ...place, layout: { "text-field": "{name}" } }),
    ).toBe(true);
    expect(isBasemapName({ ...place, "source-layer": undefined })).toBe(false);
    expect(
      isBasemapName({
        ...place,
        layout: { "text-field": ["get", "addr_housenumber"] },
      }),
    ).toBe(false);
    expect(isBasemapName({ ...place, layout: { "icon-image": "pin" } })).toBe(
      false,
    );
    expect(isBasemapName({ id: "route", source: "drive", type: "line" })).toBe(
      false,
    );
  });

  test("MapLibre prefers Simplified Chinese, then Chinese, local and English names", () => {
    expect(
      validateStyleMin({
        version: 8,
        glyphs: "https://example.com/fonts/{fontstack}/{range}.pbf",
        sources: {
          basemap: {
            type: "vector",
            tiles: ["https://example.com/{z}/{x}/{y}.mvt"],
          },
        },
        layers: [{ ...place, layout: { "text-field": chineseMapName } }],
      }),
    ).toEqual([]);
    const result = createExpression(
      chineseMapName,
      "layers[0].layout.text-field",
    );
    if (result.result === "error") throw result.value[0];
    const name = (properties: Record<string, string>, zoom = 7) =>
      result.value.evaluate({ zoom }, { type: "Point", properties }).toString();
    expect(
      name({ "name:zh-Hans": "伦敦", "name:zh": "倫敦", name: "London" }),
    ).toBe("伦敦");
    expect(name({ "name:zh": "伦敦", name: "London" })).toBe("伦敦");
    expect(
      name(
        { "name:zh-Hans": "", name: "中山路", "name:en": "Zhongshan Road" },
        15,
      ),
    ).toBe("中山路");
    expect(name({ name: "", "name:en": "Central Park" })).toBe("Central Park");
    expect(name({})).toBe("");
  });
});
