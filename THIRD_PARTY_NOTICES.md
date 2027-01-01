# Third-party notices

## My Tesla and TeslaMate

This is a modified version of [My Tesla by woosal1337 and contributors](https://github.com/woosal1337/my-tesla/tree/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66). The [change log](CHANGELOG.md#unreleased) identifies this repository’s changes. The project continues under the [GNU Affero General Public License, version 3 or later](LICENSE), without warranty to the extent permitted by law.

This project is an unofficial community tool and is not affiliated with, endorsed by, or supported by the official TeslaMate project.

Parts of the SQL adapt queries from the [TeslaMate Grafana dashboards](https://github.com/teslamate-org/teslamate/tree/v4.6.0/grafana/dashboards). The dashboard reads the PostgreSQL schema directly. This integration falls outside the [project’s supported MQTT interface](https://github.com/teslamate-org/teslamate/blob/v4.6.0/README.md#license). See the [query modules](docs/architecture.md) and [battery calculation](docs/decisions/0050-battery-health.md).

Keep [NOTICE.TeslaMate.txt](NOTICE.TeslaMate.txt) intact with distributions. It reproduces [the v4.6.0 notice](https://github.com/teslamate-org/teslamate/blob/v4.6.0/NOTICE), including additional terms and earlier MIT notices. Review the separate [trademark policy](https://github.com/teslamate-org/teslamate/blob/main/TRADEMARK.md) before using the name or logos.

## UI components included in the source tree

The following components include code under the MIT License. The permission and warranty terms below apply to both entries.

- [shadcn/ui](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md) · [button](src/components/ui/button.tsx), [chart](src/components/ui/chart.tsx) and [dropdown menu](src/components/ui/dropdown-menu.tsx). Copyright (c) 2023 shadcn
- [mapcn](https://github.com/AnmolSaini16/mapcn/blob/main/LICENSE) · [map](src/components/ui/map.tsx) with a local MapLibre worker URL and localized zoom button labels. Copyright (c) 2025 Anmoldeep Singh

### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Inter font

The web and native apps use Inter. Copyright 2020 The Inter Project Authors. The [font copyright and SIL Open Font License 1.1](public/licenses/Inter-OFL.txt) ship in the web image under `/licenses/Inter-OFL.txt`. Include the matching license with any app that packages the fonts.

## Maps, libraries and marks

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide map data and [CARTO](https://carto.com/attributions) provides the basemaps. Keep the map attribution visible.

The dashboard uses [Recharts](https://recharts.org), [MapLibre](https://maplibre.org/) and [NumberFlow](https://number-flow.barvian.me). The [web](package.json) and [mobile](mobile/package.json) dependencies retain their own licenses. Check the notices in the packages included in each distributed build.

Tesla and the Tesla marks belong to Tesla, Inc. The license for this project grants no rights to third-party trademarks or vehicle renders. This community project is independent of Tesla, Inc. and the TeslaMate project.
