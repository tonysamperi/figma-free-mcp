# Figma Free MCP

This project implements a Model Context Protocol (MCP) integration between MCP-compatible AI clients and Figma, allowing AI agents to read designs and modify them programmatically.

<p align="center"><img src="assets/mcp-bridge-local-logo.jpeg" alt="MCP Bridge Local" width="220"></p>
<p align="center"><img src="assets/figma-free-mcp-plugin-banner.jpeg" alt="Figma Free MCP Plugin connecting Figma to a local MCP server" width="100%"></p>

## Project Structure

- `src/server` - TypeScript MCP server for Figma integration
- `src/figma-plugin` - TypeScript Figma plugin source
- `src/socket.ts` - WebSocket server that facilitates communication between the MCP server and Figma plugin

`npm run build` emits the MCP server to `dist/server/`, the WebSocket relay to `dist/socket/` and the Figma plugin bundle, `manifest.json` and `ui.html` to `dist/figma-plugin/`.

## How to use

Follow the [Getting Started](#getting-started) steps to start the relay and MCP server, install the plugin and connect it to your MCP client.

## Getting Started

### 1. Build and configure the MCP server

Choose how to run the MCP server:

- **Docker:** run `npm run docker` from the repository root. This builds the image, starts the WebSocket relay and MCP server in the container, and publishes the relay at `ws://localhost:3055` for the Figma plugin. Do not start a separate local relay at the same time.
- **Node.js (24 or newer):** run `npm install` and `npm run build`, then configure your MCP client to launch `npm start` from the repository root. `npm start` starts the local WebSocket relay and MCP server together; the MCP server uses stdio and should be launched by the MCP client.

The MCP server can be used with any client that supports MCP; the configuration syntax depends on the client. The example below uses Cursor's configuration format. Replace `/path/to/figma-free-mcp` with the absolute path to the repository's root folder on your computer — the folder containing `package.json` (not the `dist` folder). `npm --prefix` runs the command from that folder, where `npm start` reads the `start` script and its dependencies; this script launches `dist/docker/docker.js`. The `dist` folder contains build output only, not the package configuration needed by `npm start`. For example, if you cloned the repository into `Projects` in your home folder, use `/Users/your-name/Projects/figma-mcp-free` on macOS. Run `npm install` and `npm run build` in the repository root before starting the MCP client.

```json
{
  "mcpServers": {
    "FigmaFreeMCP": {
      "command": "npm",
      "args": ["--prefix", "/path/to/figma-free-mcp", "start"]
    }
  }
}
```
The plugin's Connect panel also displays the published-package configuration using `npx`. Use that configuration if you are running the published MCP package instead of this local checkout.

### 2. Install the Figma plugin

- **From the Community:** install the [Figma Free MCP plugin](https://www.figma.com/community/plugin/XXX) in Figma.
- **Locally:** run `npm run build:plugin` (or `npm run build`) and, in the Figma desktop app, choose **Plugins → Development → Import plugin from manifest...**. Select `dist/figma-plugin/manifest.json`.

### 3. Connect Figma and your MCP client

Open a Figma document, run the plugin and press **Connect**. Add the configuration shown in the plugin to your MCP client (use the local configuration above when running from this checkout), then call the `join_channel` MCP tool with the channel shown in the plugin. The plugin saves the channel in the Figma document and reconnects to it automatically; the MCP server also rejoins it after a WebSocket reconnection.

## MCP Tools

The MCP server provides the following tools for interacting with Figma:

### Document & Selection

- `get_document_info` - Get information about the current Figma document
- `get_selection` - Get information about the current selection
- `read_my_design` - Get detailed node information about the current selection without parameters
- `get_node_info` - Get detailed information about a specific node
- `get_nodes_info` - Get detailed information about multiple nodes by providing an array of node IDs
- `set_focus` - Set focus on a specific node by selecting it and scrolling viewport to it
- `set_selections` - Set selection to multiple nodes and scroll viewport to show them

### Annotations

- `get_annotations` - Get all annotations in the current document or specific node
- `set_annotation` - Create or update an annotation with markdown support
- `set_multiple_annotations` - Set multiple annotations in parallel on a node
- `scan_nodes_by_types` - Scan child nodes with specific types in the selected Figma node

### Prototyping & Connections

- `get_reactions` - Get prototype reactions from multiple nodes; process the result immediately with `reaction_to_connector_strategy` before calling `create_connections`
- `set_default_connector` - Set a copied connector node as the default connector for creating connections
- `create_connections` - Create FigJam connector lines between nodes, based on prototype flows or custom mapping

### Creating Elements

- `create_rectangle` - Create a new rectangle with position, size, and optional name
- `create_frame` - Create a new frame with position, size, and optional name
- `create_section` - Create a section to group related content on the canvas
- `create_text` - Create a new text node with customizable font properties

### Modifying text content

- `scan_text_nodes` - Scan all text nodes in the selected Figma node
- `set_text_content` - Set the text content of a single text node
- `set_multiple_text_contents` - Batch update multiple text nodes efficiently

### Auto Layout & Spacing

- `set_layout_mode` - Set the layout mode and wrap behavior of a frame (NONE, HORIZONTAL, VERTICAL)
- `set_padding` - Set padding values for an auto-layout frame (top, right, bottom, left)
- `set_axis_align` - Set primary and counter axis alignment for auto-layout frames
- `set_layout_sizing` - Set horizontal and vertical sizing modes for auto-layout frames (FIXED, HUG, FILL)
- `set_item_spacing` - Set distance between children in an auto-layout frame

### Styling

- `set_fill_color` - Set the fill color of a node (RGBA)
- `set_stroke_color` - Set the stroke color and weight of a node
- `set_corner_radius` - Set the corner radius of a node with optional per-corner control
- `set_image_fill` - Fill a node with an image from a local file path, URL, or base64 data (FILL, FIT, CROP, or TILE)

### Layout & Organization

- `move_node` - Move a node to a new position
- `resize_node` - Resize a node with new dimensions
- `delete_node` - Delete a node
- `delete_multiple_nodes` - Delete multiple nodes at once efficiently
- `clone_node` - Create a copy of an existing node with optional position offset
- `rename_node` - Rename a node
- `set_parent` - Move a node into a new parent (section, frame or group), preserving its absolute position by default

### Components & Styles

- `get_styles` - Get information about local styles
- `get_local_components` - Get information about local components
- `create_component_instance` - Create an instance of a component
- `create_component_from_node` - Create a component from an existing node
- `swap_instance_component` - Swap a component instance to another local component
- `get_instance_overrides` - Extract override properties from a selected component instance
- `set_instance_overrides` - Apply copied overrides to target instances, swapping them to the source component

### Export & Advanced

- `export_node_as_image` - Export a node as an image (PNG, JPG, SVG, or PDF) - limited support on image currently returning base64 as text

### Connection Management

- `join_channel` - Join a specific channel to communicate with Figma

### MCP Prompts

The MCP server includes several helper prompts to guide you through complex design tasks:

- `design_strategy` - Best practices for working with Figma designs
- `read_design_strategy` - Best practices for reading Figma designs
- `text_replacement_strategy` - Systematic approach for replacing text in Figma designs
- `annotation_conversion_strategy` - Strategy for converting manual annotations to Figma's native annotations
- `swap_overrides_instances` - Strategy for transferring overrides between component instances in Figma
- `reaction_to_connector_strategy` - Strategy for converting Figma prototype reactions to connector lines using the output of 'get_reactions', and guiding the use 'create_connections' in sequence

## Development

### Building the Figma Plugin

1. Navigate to the Figma plugin directory:

   ```
   cd src/figma-plugin
   ```

2. Edit the TypeScript plugin entry and `ui.html`

## Best Practices

When working with the Figma MCP:

1. Always join a channel before sending commands
2. Get document overview using `get_document_info` first
3. Check current selection with `get_selection` before modifications
4. Use appropriate creation tools based on needs:
   - `create_frame` for containers
   - `create_rectangle` for basic shapes
   - `create_text` for text elements
5. Verify changes using `get_node_info`
6. Use component instances when possible for consistency
7. Handle errors appropriately as all commands can throw exceptions
8. For large designs:
   - Use chunking parameters in `scan_text_nodes`
   - Monitor progress through WebSocket updates
   - Implement appropriate error handling
9. For text operations:
   - Use batch operations when possible
   - Consider structural relationships
   - Verify changes with targeted exports
10. For converting legacy annotations:
    - Scan text nodes to identify numbered markers and descriptions
    - Use `scan_nodes_by_types` to find UI elements that annotations refer to
    - Match markers with their target elements using path, name, or proximity
    - Categorize annotations appropriately with `get_annotations`
    - Create native annotations with `set_multiple_annotations` in batches
    - Verify all annotations are properly linked to their targets
    - Delete legacy annotation nodes after successful conversion
11. Visualize prototype noodles as FigJam connectors:

- Use `get_reactions` to extract prototype flows,
- set a default connector with `set_default_connector`,
- and generate connector lines with `create_connections` for clear visual flow mapping.

## License

MIT
