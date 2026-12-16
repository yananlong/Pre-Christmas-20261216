// Types for capabilities.js. See README.md for behaviour and guarantees.

export const MAX_CHOICES: 4;
export const NODE_ACTIONS: readonly ['click', 'scroll_forward', 'scroll_backward'];
export const SCROLL_DIRECTIONS: readonly ['up', 'down'];
export const RESET_EVENTS: readonly ['targetChanged', 'targetUnverified', 'targetDeclined', 'dismiss'];

export type NodeAction = 'click' | 'scroll_forward' | 'scroll_backward';
export type ScrollDirection = 'up' | 'down';
export type Status = 'ok' | 'blocked' | 'stale' | 'unsupported' | 'error';
export type Reason =
  | 'none' | 'invalid_request' | 'accessibility_disconnected' | 'not_approved' | 'foreground_mismatch'
  | 'package_not_allowed' | 'no_window' | 'no_snapshot' | 'snapshot_stale' | 'node_not_found'
  | 'node_changed' | 'action_not_supported' | 'dispatch_failed';

export interface Choice { id: string; label: string }

export interface SnapshotNode {
  /** Valid only for the snapshot it came from, e.g. "s7n12". */
  id: string;
  /** Simple class name, e.g. "TextView". */
  role: string;
  /** Cleaned and truncated to 80 characters; always "" for editable fields. */
  text: string;
  description: string;
  /** Resource id name such as "com.app:id/like_button", or "". */
  viewId: string;
  /** Screen pixels, clipped to the screen. */
  bounds: { left: number; top: number; right: number; bottom: number };
  clickable: boolean;
  scrollable: boolean;
  editable: boolean;
  enabled: boolean;
}

export interface Snapshot {
  status: Status;
  reason: Reason;
  /** Present only when status is "ok". */
  packageName?: string;
  snapshotId?: string;
  takenAt?: number;
  maxAgeMs?: number;
  /** True when the tree had more than the node, depth or visit limits. */
  truncated?: boolean;
  screen?: { width: number; height: number };
  /** Empty unless status is "ok". At most 150 entries. */
  nodes: SnapshotNode[];
}

export interface ActionResult {
  status: Status;
  reason: Reason;
  effect?: string;
  id?: string;
  count?: number;
}

export interface Subscription { remove(): Promise<void> }

export interface Capabilities {
  readonly packageName: string | null;
  getForegroundSnapshot(): Promise<Snapshot>;
  performNodeAction(request: { id: string; action: NodeAction }): Promise<ActionResult>;
  scroll(direction: ScrollDirection): Promise<ActionResult>;
  back(): Promise<ActionResult>;
  setChoices(choices: Choice[]): Promise<ActionResult>;
  clearChoices(): Promise<ActionResult>;
  onChoice(handler: (event: { id: string; label: string; targetPackage?: string }) => void): Subscription;
  onReset(handler: (event: { event: (typeof RESET_EVENTS)[number] } & Record<string, unknown>) => void): Subscription;
}

export function createCapabilities(plugin: unknown): Capabilities;
export function validateChoices(choices: Choice[]): Choice[];
export function validateNodeAction(request: { id: string; action: NodeAction }): { id: string; action: NodeAction };
export function validateDirection(direction: ScrollDirection): ScrollDirection;
export function findNodes(snapshot: Pick<Snapshot, 'nodes'>, criteria?: {
  viewId?: string; viewIdIncludes?: string; textIncludes?: string; clickable?: boolean; scrollable?: boolean;
}): SnapshotNode[];
export function tileIds(choices: Choice[]): string[];
export function tileAt(x: number, y: number, ids: string[]): string | null;
