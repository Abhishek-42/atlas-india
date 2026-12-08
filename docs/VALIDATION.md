# Refactor validation

- Original saved V1.0 static release used as the working source; public repository files and documentation were inspected, but direct Git cloning and byte-for-byte remote verification were blocked.
- All 24 JavaScript files passed Node syntax checks. All 14 CSS files passed top-level CSS parsing.
- Reassembling the JavaScript and CSS in manifest order reproduces the original sources exactly (excluding the added strict directives). The homepage body and About page are unchanged.
- Existing offline Chromium regression suite passed with zero JavaScript errors. Individual local assets were injected in manifest order with synthetic geometry and a mocked MapLibre API; HTTP paths were checked with Python.
- Desktop and mobile mock-render comparisons showed matching layout, with occasional small rasterization differences on repeated captures. This is not an independent test of real WebGL output or live geographical providers.
- Browser navigation to local URLs is blocked in the test environment, so direct browser loading of remote assets and the CSS import manifest was not independently verified. No deployment was performed.
