import { describe, expect, test } from "bun:test";
import { project, sourceLinks } from "./project";

const repo = "https://github.com/ExcelsiorW/my-tesla-cn";
const base = "5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66";
const revision = "abcdef0123456789abcdef0123456789abcdef01";

describe("project links", () => {
  test("keeps installation and documentation in this repository", () => {
    expect(project.repositoryUrl).toBe(repo);
    expect(project.docsUrl).toBe(`${repo}#documentation`);
    expect(project.installUrl).toBe(`${repo}/blob/main/docs/installation.md`);
    expect(project.upstream).toBe("woosal1337/my-tesla");
  });

  test("pins the tree, license and comparison to the same build", () => {
    expect(sourceLinks(` ${revision.toUpperCase()}\n`)).toEqual({
      revision,
      source: `${repo}/tree/${revision}`,
      compare: `${repo}/compare/${base}...${revision}`,
      license: `${repo}/blob/${revision}/LICENSE`,
    });
  });

  test.each([
    undefined,
    "",
    "abcdef0",
    "g".repeat(40),
    "https://example.org",
    `${revision}?token=test`,
  ])(
    "uses the branch without exposing an invalid build value (%s)",
    (value) => {
      expect(sourceLinks(value)).toEqual({
        revision: null,
        source: `${repo}/tree/main`,
        compare: `${repo}/compare/${base}...main`,
        license: project.licenseUrl,
      });
    },
  );
});
