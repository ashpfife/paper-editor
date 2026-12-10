import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { CommandController } from "./controller";

/**
 * A ProseMirror plugin (via a TipTap extension) that hands every keydown to the
 * command controller before any other keymap sees it. TipTap's suggestion
 * utility isn't used: it works off trigger text in the document, and here the
 * trigger never enters the document.
 */
export function commandExtension(controller: CommandController) {
  return Extension.create({
    name: "commandSystem",
    priority: 10000,
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("commandSystem"),
          props: {
            handleKeyDown: (view, event) => controller.handleKeyDown(view, event),
            // Text that arrives without a keydown (IME, dictation, automation)
            // still goes through the command parser.
            handleTextInput: (view, _from, _to, text) => controller.handleTextInput(view, text),
            handleDOMEvents: {
              mouseup: (view) => {
                controller.onMouseUp(view);
                return false;
              },
              blur: () => {
                controller.onBlur();
                return false;
              },
            },
          },
          view: (view) => {
            controller.attach(view);
            return {
              update: (v, prev) => controller.onViewUpdate(v, prev),
              destroy: () => controller.detach(view),
            };
          },
        }),
      ];
    },
  });
}
