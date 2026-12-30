import {SmpCommandNames} from "../figma-plugin/smp-command-names.enum.js";
//
import {SmpAccess} from "./smp-access.namespace.js";

export class SmpCommandAccess {
    // ───────────────────────────────
    // 🟥 PRIVATE STATIC FIELDS
    // ───────────────────────────────
    private static readonly _READ_ONLY_COMMANDS = new Set<string>([
        SmpCommandNames.GET_ANNOTATIONS,
        SmpCommandNames.GET_DOCUMENT_INFO,
        SmpCommandNames.GET_INSTANCE_OVERRIDES,
        SmpCommandNames.GET_LOCAL_COMPONENTS,
        SmpCommandNames.GET_NODE_INFO,
        SmpCommandNames.GET_NODES_INFO,
        SmpCommandNames.GET_REACTIONS,
        SmpCommandNames.GET_SELECTION,
        SmpCommandNames.GET_STYLES,
        SmpCommandNames.READ_MY_DESIGN,
        SmpCommandNames.SCAN_NODES_BY_TYPES,
        SmpCommandNames.SCAN_TEXT_NODES,
        SmpCommandNames.EXPORT_NODE_AS_IMAGE,
        SmpCommandNames.EXPORT_NODES_AS_SVG,
        SmpCommandNames.FIND_COMPONENT
    ]);

    // ───────────────────────────────
    // 🟩 PUBLIC STATIC METHODS
    // ───────────────────────────────
    static isAllowed(command: string, role: SmpAccess.Role): boolean {
        return role === SmpAccess.ROLES.READ_WRITE || this._READ_ONLY_COMMANDS.has(command);
    }
}