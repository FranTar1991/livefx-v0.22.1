import { DETECTION_RULES, getDetectionRule, getDetectionRulesFor, listDetectionRuleSummaries, validateDetectionRules } from "../../shared/detection-config";
import type { DetectionMethod, DetectionRuleId, DetectionRuleSummary } from "../../shared/contracts";
import type { DetectionRule } from "../../shared/detection-config";

/** Read-only registry for all supported voice, face, and gesture triggers. */
export class DetectionRegistry {
  constructor() {
    const errors = validateDetectionRules();
    if (errors.length) throw new Error(`Invalid detection configuration:\n${errors.join("\n")}`);
  }

  list(): DetectionRule[] { return DETECTION_RULES.map(rule => ({ ...rule, trigger: { ...rule.trigger } as DetectionRule["trigger"] })); }
  listSummaries(): DetectionRuleSummary[] { return listDetectionRuleSummaries(); }
  get(id: DetectionRuleId): DetectionRule | undefined { return getDetectionRule(id); }
  forMethod(method: DetectionMethod): DetectionRule[] { return getDetectionRulesFor(method).map(rule => ({ ...rule })); }
}
