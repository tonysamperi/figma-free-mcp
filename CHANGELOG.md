# Changelog

## [1.6.0] - 2026-12-30

### Added
- Expanded `find_component` to search component and component-set descriptions, return descriptions, and prioritise name matches.

## [1.5.0] - 2026-12-30

### Added
- Added `find_component` MCP tool (read-only) to search local components and component sets by name with their property definitions and variant lists.
- Added `set_instance_properties` MCP tool to set variant and component properties on an instance, with validation and `dryRun` preview support.
- Added `dryRun` preview support to `swap_instance_component` to inspect source/target components before swapping.

## [1.4.0] - 2026-12-30

### Added
- Added synthesised Web Audio notification sounds in the plugin UI for connection, disconnection, new access requests and session revocations.
- Added a persistent mute toggle button in the plugin header (stored in `clientStorage` via `soundsEnabled`).

## [1.3.0] - 2026-12-30

### Added
- Added `export_nodes_as_svg` MCP tool to export one or more Figma nodes as SVG markup in bulk (available in read-only sessions).

### Fixed
- Fixed `export_node_as_image` to forward and honour the requested `format` (`PNG`, `JPG`, `SVG`, `PDF`), use proper export settings without `constraint` for `SVG`/`PDF`, and return raw SVG markup as text when `format` is `SVG`.

## [1.2.0] - 2026-12-30

### Added
- Added a button in the plugin access manager to switch an active read-write (`RW`) session back to read-only (`R`).

## [1.1.0] - 2026-12-29

### Changed
- Replaced shared channel broadcasts with private MCP-to-document sessions, manual plugin approval and per-session read/write roles.

### Added
- Added a local bootstrap launcher that installs dependencies and rebuilds stale outputs before starting the MCP server.

## [1.0.0] - 2026-12-28

### Added
- Initial release of Figma Free MCP, connecting AI clients to Figma through an MCP server and plugin.
- MCP tools for reading and editing documents, nodes, components, styles, annotations, layouts and prototype connections.
- A WebSocket relay for plugin/server communication, with document identity persistence and reconnection support.
- Docker support to start the relay and MCP server together.