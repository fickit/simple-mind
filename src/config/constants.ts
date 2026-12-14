/** Obsidian plugin id. */
export const PLUGIN_ID = "simple-mind";

/** Custom view type used by the map view. */
export const VIEW_TYPE_MAP = "simple-mind-map";

/** File extension handled by the plugin, without the leading dot. */
export const FILE_EXTENSION = "mindmap";

/** Frontmatter key owned by the plugin. */
export const FRONTMATTER_KEY = "mindmap";

/** Built-in theme id used when a file or setting does not choose one. */
export const DEFAULT_THEME_ID = "meadow";

/** Canonical source indentation width. */
export const INDENT_WIDTH = 2;

/** Canonical unordered list marker. */
export const LIST_MARKER = "-";

/** Maximum number of source snapshots kept for undo. */
export const HISTORY_LIMIT = 100;

/** Minimum and maximum zoom scale. */
export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 2.5;

/** Node count above which the renderer mounts only what the viewport shows. */
export const CULLING_THRESHOLD = 1200;

/** World distance kept mounted around the viewport while culling is active. */
export const CULLING_MARGIN = 400;

/** Initial inline-editor width for a new, empty node. */
export const NEW_NODE_EDITOR_WIDTH = 120;

/** Diameter of a floating node control. */
export const NODE_CONTROL_SIZE = 20;

/** Gap between a node edge and its nearest floating control. */
export const NODE_CONTROL_GAP = 8;

/** Gap between the collapse and add controls. */
export const NODE_CONTROL_SPACING = 4;

/** Distance from a node edge to the center of its collapse control. */
export const NODE_CONTROL_CENTER = NODE_CONTROL_GAP + NODE_CONTROL_SIZE / 2;

/** Distance from a node edge to the outer edge of its farthest floating control. */
export const NODE_CONTROL_EXTENT = NODE_CONTROL_GAP + NODE_CONTROL_SIZE * 2 + NODE_CONTROL_SPACING;

/** Distance an orthogonal connector travels before elbowing toward its children. */
export const CONNECTOR_LEAD = NODE_CONTROL_CENTER;

/** Minimum parent-child gap that keeps node controls clear. */
export const CONNECTOR_CLEARANCE = NODE_CONTROL_EXTENT + NODE_CONTROL_GAP + 2;

/** Numeric bounds for per-file layout and style settings. */
export const LIMITS = {
  spacingX: { min: 8, max: 240 },
  spacingY: { min: 4, max: 120 },
  maxWidth: { min: 120, max: 600 },
  fontSize: { min: 8, max: 32 },
  lineWidth: { min: 0, max: 6 },
  nodeBorderWidth: { min: 0, max: 8 },
  nodeWidth: { min: 60, max: 800 },
  lineHeight: { min: 1, max: 3 },
} as const;

/** Display value for color inputs when the active token is not a hex color. */
export const COLOR_INPUT_FALLBACK = "#888888";

/** Default height cap for an image rendered inside a node. */
export const INLINE_IMAGE_MAX_HEIGHT = 140;

/** Placeholder box used until an inline image reports its natural size. */
export const INLINE_IMAGE_PLACEHOLDER_WIDTH = 200;
export const INLINE_IMAGE_PLACEHOLDER_HEIGHT = 120;

/** Gap between a summary bracket and the node it attaches to. */
export const SUMMARY_BRACKET_GAP = 12;

/** Length of the short end caps that point at covered nodes. */
export const SUMMARY_BRACKET_CAP = 10;

/** Whitespace kept around an exported map. */
export const EXPORT_PADDING = 48;

/** Raster scale used when exporting PNG images. */
export const EXPORT_PNG_SCALE = 2;

/** Largest width or height an exported PNG may reach. */
export const EXPORT_MAX_DIMENSION = 8192;

/** Maximum number of inline autocomplete candidates shown while editing. */
export const INLINE_SUGGESTION_LIMIT = 8;

/** Default height of a mind map embedded in a Markdown note. */
export const EMBED_DEFAULT_HEIGHT = 360;

/** Smallest allowed height of an embedded mind map. */
export const EMBED_MIN_HEIGHT = 240;

/** Largest allowed height of an embedded mind map. */
export const EMBED_MAX_HEIGHT = 720;
