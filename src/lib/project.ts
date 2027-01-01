const repository = "ExcelsiorW/my-tesla-cn";
const repositoryUrl = `https://github.com/${repository}`;
const branch = "main";
const upstreamRevision = "5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66";

export const project = {
  name: "My Tesla",
  repository,
  repositoryUrl,
  branch,
  upstream: "woosal1337/my-tesla",
  upstreamRevision,
  docsUrl: `${repositoryUrl}#documentation`,
  installUrl: `${repositoryUrl}/blob/${branch}/docs/installation.md`,
  licenseUrl: `${repositoryUrl}/blob/${branch}/LICENSE`,
  teslamateUrl: "https://github.com/teslamate-org/teslamate",
  teslamateDisclaimer:
    "This project is an unofficial community tool and is not affiliated with, endorsed by, or supported by the official TeslaMate project.",
  demoCarId: 2,
} as const;

export function sourceLinks(value: string | undefined) {
  const sha = value?.trim();
  const revision =
    sha && /^[0-9a-f]{40}$/i.test(sha) ? sha.toLowerCase() : null;
  const ref = revision ?? branch;
  return {
    revision,
    source: `${repositoryUrl}/tree/${ref}`,
    compare: `${repositoryUrl}/compare/${upstreamRevision}...${ref}`,
    license: `${repositoryUrl}/blob/${ref}/LICENSE`,
  };
}

export type SourceLinks = ReturnType<typeof sourceLinks>;
