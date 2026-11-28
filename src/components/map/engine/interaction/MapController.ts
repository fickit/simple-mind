import type {
  BranchSide,
  MindMapDocument,
  MindMapMeta,
  MindNode,
  NodeStyle,
} from "../../../../types/mindmap";
import { SourceHistory } from "../history/SourceHistory";
import { containsNode, findNodeById, findParentById, type ParentMatch } from "../model/tree";
import { cloneNodeStyle } from "../parser/nodeStyle";
import { parseSource } from "../parser/parser";
import { serializeDocument } from "../parser/serializer";

/** Kind of node insertion. */
export type AddKind = "child" | "sibling";

/** Drop position for a move command. */
export type MovePosition = "child" | "before" | "after";

/** Clipboard-friendly subtree without runtime ids. */
export interface CopiedNode {
  text: string;
  children: CopiedNode[];
  style?: NodeStyle;
  side?: BranchSide;
}

/** State captured while a new node is being edited. */
export interface PendingAdd {
  node: MindNode;
  parentId: string;
  previousSource: string;
}

let editNodeId = 1;

/** Creates a node id that cannot collide with parser ids. */
function createNodeId(): string {
  const id = `e${editNodeId}`;
  editNodeId += 1;
  return id;
}

/** Creates an empty node for inline editing. */
function createNode(text = ""): MindNode {
  return {
    id: createNodeId(),
    text,
    children: [],
    collapsed: false,
  };
}

/** Applies map commands to a document and keeps source/history in sync. */
export class MapController {
  private document: MindMapDocument;
  private source: string;
  private readonly history = new SourceHistory();
  private readonly onChange: (source: string) => void;

  /**
   * @param document Parsed document.
   * @param source Original source text.
   * @param onChange Called after a command produces new source.
   */
  constructor(document: MindMapDocument, source: string, onChange: (source: string) => void) {
    this.document = document;
    this.source = source;
    this.onChange = onChange;
  }

  /** Returns the current document. */
  getDocument(): MindMapDocument {
    return this.document;
  }

  /** Returns the current source. */
  getSource(): string {
    return this.source;
  }

  /** Returns true when undo is available. */
  canUndo(): boolean {
    return this.history.canUndo();
  }

  /** Returns true when redo is available. */
  canRedo(): boolean {
    return this.history.canRedo();
  }

  /** Returns true when the id belongs to the root. */
  isRoot(nodeId: string): boolean {
    return this.document.root.id === nodeId;
  }

  /** Finds a node by id. */
  findNode(nodeId: string): MindNode | null {
    return findNodeById(this.document.root, nodeId);
  }

  /** Finds a node's parent and index. */
  findParent(nodeId: string): ParentMatch | null {
    return findParentById(this.document.root, nodeId);
  }

  /** Returns true when a node can move to the target. */
  canMove(nodeId: string, targetId: string): boolean {
    if (nodeId === targetId || this.isRoot(nodeId)) return false;
    const node = this.findNode(nodeId);
    const target = this.findNode(targetId);
    return !!node && !!target && !containsNode(node, targetId);
  }

  /** Returns true when a node is a summary block. */
  isSummary(nodeId: string): boolean {
    return (this.findNode(nodeId)?.summary ?? 0) > 0;
  }

  /** Returns true when the selected nodes form one contiguous sibling range. */
  canSummarize(nodeIds: string[]): boolean {
    return this.summaryRange(nodeIds) !== null;
  }

  /**
   * Inserts a summary node after a contiguous run of sibling nodes.
   *
   * @param nodeIds Sibling nodes to summarize.
   * @param label Summary label.
   */
  addSummary(nodeIds: string[], label: string): MindNode | null {
    const range = this.summaryRange(nodeIds);
    if (!range) return null;

    const summary = createNode(label.trim());
    summary.summary = range.nodes.length;
    const previousSource = this.source;
    range.parent.children.splice(range.insertIndex, 0, summary);
    this.serializeAndCommit(previousSource);
    return summary;
  }

  /** Validates a contiguous sibling selection and returns its parent range. */
  private summaryRange(
    nodeIds: string[],
  ): { parent: MindNode; nodes: MindNode[]; insertIndex: number } | null {
    const nodes = [...new Set(nodeIds)]
      .map((nodeId) => this.findNode(nodeId))
      .filter((node): node is MindNode => node !== null)
      .filter((node) => !this.isRoot(node.id));
    if (nodes.length === 0 || nodes.some((node) => node.summary)) return null;

    const parent = this.findParent(nodes[0].id)?.parent;
    if (!parent) return null;
    if (nodes.some((node) => this.findParent(node.id)?.parent.id !== parent.id)) return null;

    const indices = nodes
      .map((node) => parent.children.findIndex((child) => child.id === node.id))
      .sort((a, b) => a - b);
    if (indices.some((index, offset) => index !== indices[0] + offset)) return null;

    return {
      parent,
      nodes: indices.map((index) => parent.children[index]),
      insertIndex: indices[indices.length - 1] + 1,
    };
  }

  /**
   * Updates per-file metadata and writes it to frontmatter.
   *
   * @param patch Metadata fields to replace.
   */
  updateMeta(patch: Partial<MindMapMeta>): boolean {
    const previousSource = this.source;
    const meta = this.document.meta as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) {
        delete meta[key];
      } else {
        meta[key] = value;
      }
    }
    return this.serializeAndCommit(previousSource);
  }

  /**
   * Updates per-node style overrides and writes them to the node's source line.
   *
   * @param nodeId Node to style.
   * @param patch Style fields to replace; undefined removes a field.
   */
  updateNodeStyle(nodeId: string, patch: Partial<NodeStyle>): boolean {
    return this.updateNodeStyles([nodeId], patch);
  }

  /**
   * Updates the same style patch on several nodes in one history entry.
   *
   * @param nodeIds Nodes to style.
   * @param patch Style fields to replace; undefined removes a field.
   */
  updateNodeStyles(nodeIds: string[], patch: Partial<NodeStyle>): boolean {
    const nodes = [...new Set(nodeIds)]
      .map((nodeId) => this.findNode(nodeId))
      .filter((node): node is MindNode => node !== null);
    if (nodes.length === 0) return false;

    const previousSource = this.source;
    for (const node of nodes) this.applyStylePatch(node, patch);
    return this.serializeAndCommit(previousSource);
  }

  /** Applies one style patch to a single live node. */
  private applyStylePatch(node: MindNode, patch: Partial<NodeStyle>): void {
    const style: NodeStyle = { ...node.style };
    const record = style as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete record[key];
      else record[key] = value;
    }

    if (Object.keys(style).length === 0) delete node.style;
    else node.style = style;
  }

  /** Copies a subtree without runtime ids. */
  copySubtree(nodeId: string): CopiedNode | null {
    const node = this.findNode(nodeId);
    if (!node) return null;
    return this.copyNode(node);
  }

  /**
   * Pastes copied subtrees under a parent.
   *
   * @param parentId Destination parent.
   * @param nodes Copied subtrees.
   * @returns New root ids in insertion order.
   */
  pasteSubtree(parentId: string, nodes: CopiedNode[]): string[] {
    const parent = this.findNode(parentId);
    if (!parent || nodes.length === 0) return [];

    const previousSource = this.source;
    this.revealParent(parent);
    const ids: string[] = [];
    for (const source of nodes) {
      const node = this.cloneCopiedNode(source);
      parent.children.push(node);
      ids.push(node.id);
    }
    this.serializeAndCommit(previousSource);
    return ids;
  }

  /**
   * Adds an empty node and leaves it pending until inline editing commits.
   *
   * @param kind Insert as a child or as the next sibling.
   * @param targetId Selected node.
   * @param preferredSide Root side requested by a floating add button.
   */
  beginAdd(kind: AddKind, targetId: string, preferredSide?: BranchSide): PendingAdd | null {
    const target = this.findNode(targetId);
    if (!target) return null;

    let parent: MindNode;
    let index: number;
    if (kind === "child" || this.isRoot(targetId)) {
      parent = target;
      index = parent.children.length;
    } else {
      const match = this.findParent(targetId);
      if (!match) return null;
      parent = match.parent;
      index = match.index + 1;
    }

    const node = createNode();
    const inheritedSide = kind === "sibling" && !this.isRoot(targetId) ? target.side : undefined;
    const side = preferredSide ?? inheritedSide;
    if (parent.id === this.document.root.id && this.document.meta.layout === "mindmap") {
      if (side === "left") parent.collapsedLeft = false;
      else if (side === "right") parent.collapsedRight = false;
      else {
        parent.collapsedLeft = false;
        parent.collapsedRight = false;
      }
      if (side) node.side = side;
    } else {
      parent.collapsed = false;
    }
    parent.children.splice(index, 0, node);
    return {
      node,
      parentId: parent.id,
      previousSource: this.source,
    };
  }

  /**
   * Commits an edited new node or removes it when the label is empty.
   *
   * @param nodeId New node id.
   * @param text Committed label.
   * @param previousSource Source captured by `beginAdd`.
   */
  commitAdd(nodeId: string, text: string, previousSource: string): boolean {
    const node = this.findNode(nodeId);
    if (!node) return false;

    const label = text.trim();
    if (label === "") {
      this.removeNode(nodeId);
      return false;
    }

    node.text = label;
    return this.serializeAndCommit(previousSource);
  }

  /**
   * Removes a pending new node without changing source or history.
   *
   * @param nodeId New node id.
   */
  cancelAdd(nodeId: string): void {
    this.removeNode(nodeId);
  }

  /**
   * Renames an existing node.
   *
   * @param nodeId Node to rename.
   * @param text New label.
   */
  rename(nodeId: string, text: string): boolean {
    const node = this.findNode(nodeId);
    const label = text.trim();
    if (!node || label === "" || node.text === label) return false;

    const previousSource = this.source;
    node.text = label;
    return this.serializeAndCommit(previousSource);
  }

  /**
   * Deletes a node. The root is protected.
   *
   * @param nodeId Node to delete.
   * @returns The previous parent match, or null when rejected.
   */
  deleteNode(nodeId: string): ParentMatch | null {
    return this.deleteNodes([nodeId])[0] ?? null;
  }

  /**
   * Deletes several nodes in one history entry. Descendants of another
   * selected node are skipped because their parent already removes them.
   *
   * @param nodeIds Nodes to delete.
   * @returns The removed parent matches.
   */
  deleteNodes(nodeIds: string[]): ParentMatch[] {
    const targets = this.topLevelSelection(nodeIds);
    if (targets.length === 0) return [];

    const previousSource = this.source;
    const matches: ParentMatch[] = [];
    for (const nodeId of targets) {
      const match = this.findParent(nodeId);
      if (!match) continue;
      match.parent.children.splice(match.index, 1);
      matches.push(match);
    }
    if (matches.length > 0) this.serializeAndCommit(previousSource);
    return matches;
  }

  /**
   * Copies several subtrees, skipping nodes nested inside another selection.
   *
   * @param nodeIds Nodes to copy.
   */
  copySubtrees(nodeIds: string[]): CopiedNode[] {
    return this.topLevelSelection(nodeIds)
      .map((nodeId) => this.findNode(nodeId))
      .filter((node): node is MindNode => node !== null)
      .map((node) => this.copyNode(node));
  }

  /**
   * Moves a node under or beside another node.
   *
   * @param nodeId Node to move.
   * @param targetId Destination node.
   * @param position Child, before, or after the destination.
   */
  moveNode(nodeId: string, targetId: string, position: MovePosition): boolean {
    if (nodeId === targetId || this.isRoot(nodeId)) return false;
    const node = this.findNode(nodeId);
    const target = this.findNode(targetId);
    if (!node || !target || containsNode(node, targetId)) return false;

    const previousSource = this.source;
    const oldParent = this.findParent(nodeId);
    if (!oldParent) return false;
    oldParent.parent.children.splice(oldParent.index, 1);

    if (position === "child") {
      target.collapsed = false;
      target.children.push(node);
    } else {
      const targetParent = this.findParent(targetId);
      if (!targetParent) {
        this.document.root.children.push(node);
      } else {
        const index = targetParent.index + (position === "after" ? 1 : 0);
        targetParent.parent.children.splice(index, 0, node);
      }
    }

    return this.serializeAndCommit(previousSource);
  }

  /**
   * Toggles runtime collapse state. This does not change source.
   *
   * @param nodeId Node to toggle.
   * @param side Side control that was clicked for a mind-map root.
   */
  toggleCollapse(nodeId: string, side?: "left" | "right" | "down"): boolean {
    const node = this.findNode(nodeId);
    if (!node || node.children.length === 0) return false;

    if (this.isRoot(nodeId) && this.document.meta.layout === "mindmap") {
      if (side === "left") node.collapsedLeft = !node.collapsedLeft;
      else if (side === "right") node.collapsedRight = !node.collapsedRight;
      else return false;
    } else {
      node.collapsed = !node.collapsed;
    }
    return true;
  }

  /** Clears the collapse state that would hide newly added children. */
  private revealParent(parent: MindNode): void {
    if (parent.id === this.document.root.id && this.document.meta.layout === "mindmap") {
      parent.collapsedLeft = false;
      parent.collapsedRight = false;
      return;
    }
    parent.collapsed = false;
  }

  /** Restores the previous source snapshot. */
  undo(): boolean {
    const previous = this.history.undo(this.source);
    if (previous === null) return false;
    const parsed = parseSource(previous);
    if (!parsed.document || parsed.errors.length > 0) return false;

    this.source = previous;
    this.document = parsed.document;
    this.onChange(this.source);
    return true;
  }

  /** Restores the next source snapshot. */
  redo(): boolean {
    const next = this.history.redo(this.source);
    if (next === null) return false;
    const parsed = parseSource(next);
    if (!parsed.document || parsed.errors.length > 0) return false;

    this.source = next;
    this.document = parsed.document;
    this.onChange(this.source);
    return true;
  }

  /** Removes a node from its parent without touching source. */
  private removeNode(nodeId: string): boolean {
    const match = this.findParent(nodeId);
    if (!match) return false;
    match.parent.children.splice(match.index, 1);
    return true;
  }

  /** Drops roots and nodes whose ancestor is also selected. */
  private topLevelSelection(nodeIds: string[]): string[] {
    const unique = [...new Set(nodeIds)].filter(
      (nodeId) => !this.isRoot(nodeId) && this.findNode(nodeId) !== null,
    );
    const selected = new Set(unique);
    return unique.filter((nodeId) => {
      let match = this.findParent(nodeId);
      while (match) {
        if (selected.has(match.parent.id)) return false;
        match = this.findParent(match.parent.id);
      }
      return true;
    });
  }

  /** Copies a live node into clipboard data. */
  private copyNode(node: MindNode): CopiedNode {
    return {
      text: node.text,
      style: cloneNodeStyle(node.style),
      side: node.side,
      children: node.children.map((child) => this.copyNode(child)),
    };
  }

  /** Clones clipboard data into live nodes with new ids. */
  private cloneCopiedNode(source: CopiedNode): MindNode {
    const node = createNode(source.text);
    node.style = cloneNodeStyle(source.style);
    node.side = source.side;
    node.children = source.children.map((child) => this.cloneCopiedNode(child));
    return node;
  }

  /** Serializes the document and records one history entry. */
  private serializeAndCommit(previousSource: string): boolean {
    const next = serializeDocument(this.document);
    if (next === this.source) return false;

    this.source = next;
    this.history.push(previousSource);
    this.onChange(next);
    return true;
  }
}
