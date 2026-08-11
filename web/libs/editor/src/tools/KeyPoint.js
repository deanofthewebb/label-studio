import { types } from "mobx-state-tree";

import BaseTool from "./Base";
import ToolMixin from "../mixins/Tool";
import { NodeViews } from "../components/Node/Node";
import { DrawingTool } from "../mixins/DrawingTool";

const _Tool = types
  .model("KeyPointTool", {
    default: types.optional(types.boolean, true),
    group: "segmentation",
    shortcut: "tool:key-point",
    smart: true,
  })
  .views(() => ({
    get tagTypes() {
      return {
        stateTypes: "keypointlabels",
        controlTagTypes: ["keypointlabels", "keypoint"],
      };
    },
    get viewTooltip() {
      return "Key Point";
    },
    get iconComponent() {
      return self.dynamic ? NodeViews.KeyPointRegionModel.altIcon : NodeViews.KeyPointRegionModel.icon;
    },
  }))
  .actions((self) => ({
    clickEv(ev, [x, y]) {
      if (!self.canStartDrawing()) return;
      if (!self.isAllowedInteraction(ev)) return;

      const c = self.control;

      if (c.type === "keypointlabels" && !c.isSelected) return;
      if (self.annotation.isReadOnly()) return;

      const keyPoint = self.createRegion({
        ...self.control?.getSnappedPoint({
          x,
          y,
        }),
        // strokeWidth is visual only, so it's in screen dimensions in config
        width: self.obj.canvasToInternalX(Number(c.strokewidth)),
        dynamic: self.dynamic,
        negative: self.dynamic && ev.altKey,
      });

      keyPoint.setDrawing(false);

      // safetunnel fork: auto-assign the parent detection on placement.
      // Point-in-box against readonly "guide" boxes (they live in self.obj.regs even when
      // hidden). All coords are percent (0..100). On overlap, pick the box the point sits
      // DEEPEST inside (max min-distance-to-edge), matching the export-time solver. The
      // labeler can re-parent afterward in the Regions panel; orphans stay unparented.
      try {
        const px = keyPoint.x;
        const py = keyPoint.y;
        let best = null;
        let bestDepth = -Infinity;
        for (const r of self.obj.regs) {
          if (r === keyPoint || r.type !== "rectangleregion" || !r.isReadOnly?.()) continue;
          if (px < r.x || px > r.x + r.width || py < r.y || py > r.y + r.height) continue;
          const depth = Math.min(px - r.x, r.x + r.width - px, py - r.y, r.y + r.height - py);
          if (depth > bestDepth) {
            bestDepth = depth;
            best = r;
          }
        }
        if (best) {
          keyPoint.setParentID(best.id);
          // Mirror the association as an editable per-region Choices result (control name
          // "detection"), value = the box's own id, so parentID and the choice are the SAME
          // token. This renders as an editable dropdown on the keypoint and round-trips on
          // export. Direct push (== the else-branch of AreaMixin.setValue) avoids mutating the
          // shared control's selection, so nothing leaks to the next keypoint.
          const detControl = self.annotation.names.get("detection");
          if (detControl) {
            keyPoint.results.push({
              area: keyPoint,
              from_name: detControl,
              to_name: keyPoint.object,
              type: detControl.resultType,
              value: { [detControl.valueType]: [best.cleanId] },
            });
          }
        }
      } catch (e) {
        /* best-effort: association also runs at export time */
      }

      keyPoint.notifyDrawingFinished();
    },
  }));

const KeyPoint = types.compose(_Tool.name, ToolMixin, BaseTool, DrawingTool, _Tool);

export { KeyPoint };
