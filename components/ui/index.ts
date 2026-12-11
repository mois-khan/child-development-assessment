/**
 * The design system's single import surface.
 *
 * Pages import from "@/components/ui" and nothing else — no page reaches for a
 * raw colour, radius or shadow. If something is missing here, it belongs here.
 */

export * from "./icons";
export * from "./illustrations";
export * from "./primitives";
export * from "./client";
export * from "./layout";
export * from "./confirm-delete-button";
export * from "./ConfirmDialog";
export * from "./error-state";
export * from "./inline-banner";

export {
  IconMessage,
  IconMail,
  IconUser,
  IconDots,
} from "./icons";
