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

Configure your MCP client to launch the local `bootstrap.js`. It installs dependencies and builds the project when needed, then starts the MCP server and ensures the WebSocket relay is available. The client starts and stops that server process; you normally do not start it yourself in a terminal. The Figma plugin connects separately to the relay. Its **Connected** status confirms the relay connection, not the MCP client's status.

## Getting Started

### 1. Prepare a local checkout

Use Node.js 24 or newer. The first launch through `bootstrap.js` automatically runs `npm ci` when dependencies are absent or out of date, then runs the build when generated files are missing or older than the source. No separate install/build step is needed for the MCP client configuration below. To prepare the checkout without starting an MCP server, run this from the repository root:

```bash
node bootstrap.js --setup-only
```

The MCP server uses stdio, so it must be launched by an MCP client that communicates with it over that process's standard input and output. Bootstrap setup messages are sent to standard error, leaving standard output available for the MCP protocol.

### 2. Configure your MCP client

The MCP server works with any MCP-compatible client, but configuration syntax varies. This example uses Cursor's format for a local checkout. Replace `/path/to/figma-free-mcp` with the absolute path to the repository root (the folder containing `bootstrap.js`). For example, a checkout in `Projects` in your home folder might be `/Users/your-name/Projects/figma-mcp-free` on macOS.

```json
{
  "mcpServers": {
    "FigmaFreeMCP": {
      "command": "node",
      "args": ["/path/to/figma-free-mcp/bootstrap.js"],
      "env": {"FIGMA_FREE_MCP_CLIENT_NAME": "Claude Desktop"}
    }
  }
}
```

When the client starts this configuration, `bootstrap.js` prepares the checkout if required and launches the MCP server. The server starts the WebSocket relay if one is not already running on port `3055`. Additional clients can reuse that relay. The process that started the relay owns it, so closing that client also stops the relay; use the standalone-relay setup below if the clients need independent lifecycles. Do not also run `npm start` or `npm run docker` in a separate terminal for the same client. The plugin's Connect panel may also show an `npx` configuration for the published package; use that instead of this local-checkout configuration when you intend to run the published package.

#### Using multiple MCP clients

Each MCP client needs its own stdio server process, but they can share the relay. Set `FIGMA_FREE_MCP_CLIENT_NAME` in each client's MCP configuration to the label you want shown in Figma; the example above uses `Claude Desktop`. If unset, the plugin shows `MCP client`. The simplest setup is to let the first client's bootstrap start the relay; subsequent clients reuse it without competing for port `3055`. The first client owns that relay, so keep it open while the other clients use it. For a relay lifecycle independent of any client, first prepare the checkout with `node bootstrap.js --setup-only`, then start it once from the repository root with `npm run socket`. Configure every MCP client with the bootstrap launcher as well:

```json
{
  "mcpServers": {
    "FigmaFreeMCP": {
      "command": "node",
      "args": ["/path/to/figma-free-mcp/bootstrap.js"],
      "env": {"FIGMA_FREE_MCP_CLIENT_NAME": "Claude Desktop"}
    }
  }
}
```

Keep the relay running while the clients use it. Since it is already running, the bootstrap starts only each client's MCP process and does not take ownership of the shared relay.

#### Using Docker

To run the MCP process in Docker, build the image once with `docker build -t figma-free-mcp .`, then configure the MCP client to launch the container (shown in Cursor format):

```json
{
  "mcpServers": {
    "FigmaFreeMCP": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-p", "127.0.0.1:3055:3055", "figma-free-mcp"]
    }
  }
}
```

The client-managed container runs the relay and MCP server together. This Docker configuration is intended for one client: each container publishes host port `3055`, so using it in multiple clients causes a port conflict. For multiple local clients, use the shared-relay setup above. To set the client label in Docker, add `-e FIGMA_FREE_MCP_CLIENT_NAME=Claude-Desktop` to the `docker run` arguments.

### 3. Install the Figma plugin

- **From the Community:** install the [Figma Free MCP plugin](https://www.figma.com/community/plugin/1719468115877770170) in Figma.
- **Locally:** run `npm run build` and, in the Figma desktop app, choose **Plugins → Development → Import plugin from manifest...**. Select `dist/figma-plugin/manifest.json`.

### 4. Connect Figma and your MCP client

Add the MCP configuration to your client and start or restart the client so it launches the server. Then open the target Figma document, run the plugin and press **Connect**. Ask the MCP client to call `request_access`; the plugin will show a pending request that you can approve or reject. Each approved request creates a private session between that MCP process and this document. The first approved session for a document gets `RW`; later sessions start as `R`. Each MCP process currently keeps one active document session; revoke it in the plugin before requesting access to another document. The plugin's session manager can transfer `RW` (the previous writer becomes `R`) or revoke a session. Read-only permissions are enforced by both the relay and the plugin.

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

- `request_access` - Request an approved private session with the connected Figma document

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

1. Call `request_access` and wait for approval before sending commands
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
