import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";

const nameFields = ["name:zh-Hans", "name:zh", "name", "name:en"];

export const chineseMapName = nameFields.reduceRight<
  ExpressionSpecification | string
>((fallback, field) => {
  const value: ExpressionSpecification = ["get", field];
  return ["case", ["!=", ["coalesce", value, ""], ""], value, fallback];
}, "");

function readsName(field: unknown): boolean {
  if (typeof field === "string") return /\{name(?::[^}]+)?\}/.test(field);
  if (!Array.isArray(field) || field[0] === "literal") return false;
  if (field[0] === "get") return nameFields.includes(field[1]);
  return field.some(readsName);
}

export function isBasemapName(layer: LayerSpecification): boolean {
  return (
    layer.type === "symbol" &&
    !!layer["source-layer"] &&
    readsName(layer.layout?.["text-field"])
  );
}
