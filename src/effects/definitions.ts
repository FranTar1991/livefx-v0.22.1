import type { EffectDefinition } from "../shared/contracts";
import { applauseEffect } from "./applause/definition";
import { cricketsEffect } from "./crickets/definition";
import { demonTransformationEffect } from "./demon-transformation/definition";
import { dramaticSilenceEffect } from "./dramatic-silence/definition";
import { fireEffect } from "./fire/definition";
import { happyEffect } from "./happy/definition";
import { horrorEffect } from "./horror/definition";
import { iceEffect } from "./ice/definition";
import { partyEffect } from "./party/definition";
import { sadEffect } from "./sad/definition";
import { superSaiyanEffect } from "./super-saiyan/definition";
import { thumbsDownEffect } from "./thumbs-down/definition";
import { thumbsUpEffect } from "./thumbs-up/definition";

/** Single list of all registered effect definitions; only active effects are enabled. */
export const ALL_EFFECT_DEFINITIONS: EffectDefinition[] = [
  demonTransformationEffect,
  superSaiyanEffect,
  { ...applauseEffect, enabled: false },
  { ...partyEffect, enabled: false },
  { ...cricketsEffect, enabled: false },
  { ...horrorEffect, enabled: false },
  { ...fireEffect, enabled: false },
  { ...iceEffect, enabled: false },
  { ...dramaticSilenceEffect, enabled: false },
  { ...sadEffect, enabled: false },
  { ...happyEffect, enabled: false },
  { ...thumbsUpEffect, enabled: false },
  { ...thumbsDownEffect, enabled: false }
];
