# Third-Party Notices

Egern Theme Studio 使用了以下开源软件包。各包版权归其作者所有，并按下列许可证分发。本仓库同时跟踪源码/构建配置与离线单文件产物 `studio/dist/index.html`；该产物会打包下表列出的直接依赖及运行时传递依赖，实际解析版本请以 `studio/pnpm-lock.yaml` 为准。

## Direct dependencies

| Package | Version range | License |
|---|---|---|
| `@material/material-color-utilities` | ^0.4.0 | Apache-2.0 |
| `@mdi/js` | ^7.4.47 | Apache-2.0 |
| `class-variance-authority` | ^0.7.1 | Apache-2.0 |
| `clsx` | ^2.1.1 | MIT |
| `framework7-icons` | ^5.0.5 | MIT |
| `glisse` | ^1.0.2 | MIT |
| `lucide-react` | ^0.511.0 | ISC |
| `radix-ui` | ^1.8.2 | MIT |
| `react` | ^19.1.0 | MIT |
| `react-colorful` | ^5.6.1 | MIT |
| `react-dom` | ^19.1.0 | MIT |
| `react-zoom-pan-pinch` | ^4.4.0 | MIT |
| `sonner` | ^2.0.8 | MIT |
| `tailwind-merge` | ^3.7.3 | MIT |
| `vaul` | ^1.1.2 | MIT |
| `tailwindcss` | 4.3.5 | MIT |
| `@tailwindcss/vite` | 4.3.5 | MIT |
| `typescript` | ^5.8.3 | Apache-2.0 |
| `vite` | ^6.3.5 | MIT |
| `@vitejs/plugin-react` | ^4.5.0 | MIT |
| `vite-plugin-singlefile` | ^2.2.0 | MIT |

## Bundled runtime transitive dependencies

The following packages are compiled into `studio/dist/index.html` by the Vite build. Resolved versions are pinned in `studio/pnpm-lock.yaml`.

| Package | Resolved version | License |
|---|---|---|
| `tslib` | 2.9.1 | 0BSD |
| `scheduler` | 0.28.0 | MIT |
| `@floating-ui/core` | 1.8.0 | MIT |
| `@floating-ui/dom` | 1.8.0 | MIT |
| `@floating-ui/react-dom` | 2.1.9 | MIT |
| `@floating-ui/utils` | 0.2.12 | MIT |
| `@radix-ui/env-check` | 0.0.2 | MIT |
| `@radix-ui/number` | 1.1.4 | MIT |
| `@radix-ui/primitive` | 1.2.1 | MIT |
| `@radix-ui/rect` | 1.1.4 | MIT |
| `@radix-ui/react-*` | See `studio/pnpm-lock.yaml` | MIT |
| `react-remove-scroll` | 2.7.2 | MIT |
| `react-remove-scroll-bar` | 2.3.8 | MIT |
| `react-style-singleton` | 2.2.3 | MIT |
| `use-callback-ref` | 1.3.3 | MIT |
| `use-sidecar` | 1.1.3 | MIT |
| `get-nonce` | 1.0.1 | MIT |
| `detect-node-es` | 1.1.0 | MIT |

## Build-time-only type & toolchain dependencies

Type-only `devDependencies` (`@types/react`, `@types/react-dom`, MIT) and build-only toolchain packages are used solely during compilation and are not distributed in `studio/dist/index.html`. One build-time transitive example:

| Package | License | Notes |
|---|---|---|
| `caniuse-lite` | CC-BY-4.0 | Browser data consumed by the Vite / Browserslist toolchain during build. |

## License texts

- MIT: <https://opensource.org/license/mit>
- ISC: <https://opensource.org/license/isc>
- 0BSD: <https://opensource.org/license/0bsd>
- Apache-2.0: <https://www.apache.org/licenses/LICENSE-2.0>
- CC-BY-4.0: <https://creativecommons.org/licenses/by/4.0/>

## Disclaimer

This project is an unofficial community tool. It is not affiliated with,
sponsored by, or endorsed by Egern or Apple Inc. "Egern", "iOS", "Apple",
"iPhone" and related names are trademarks of their respective owners. Apple
system colors and measurements are referenced for interoperability and design
documentation only. No Apple or Egern proprietary assets, fonts, or
screenshots are distributed with this repository.
