import { useState } from "react";
import { AVATAR_PARTS, optionsOf, randomAvatar, type Avatar as AvatarData, type AvatarPart } from "../../../shared/avatar.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import { random } from "../net.ts";
import { Button } from "../ui/common.tsx";
import { Avatar } from "./Avatar.tsx";
import { COLORS } from "./parts.tsx";

export function Editor({ value, onChange }: { value: AvatarData; onChange: (avatar: AvatarData) => void }) {
  const [part, setPart] = useState<AvatarPart>("body");
  const options = Array.from({ length: optionsOf(part) }, (_, i) => i);
  const chosen = value[part] ?? 0;
  const label = (i: number) => (part === "cheer" ? fi.join.cheers[i]! : fi.join.option(fi.join.parts[part], i + 1));
  return (
    <div className="editor">
      <div className="editor-top">
        <Avatar avatar={value} pose={part === "cheer" ? "celebrate" : "wait"} />
        <Button onClick={() => onChange(randomAvatar(random))}>🎲 {fi.join.reroll}</Button>
      </div>
      <div className="editor-tabs" role="group">
        {AVATAR_PARTS.map((p) => (
          <Button key={p} aria-pressed={p === part} onClick={() => setPart(p)}>
            {fi.join.parts[p]}
          </Button>
        ))}
      </div>
      <div className={part === "cheer" ? "editor-options three" : "editor-options"} role="group" aria-label={fi.join.parts[part]}>
        {options.map((i) => (
          <button
            key={i}
            type="button"
            className="editor-option"
            aria-pressed={chosen === i}
            aria-label={label(i)}
            onClick={() => onChange({ ...value, [part]: i })}
          >
            {part === "color" ? (
              <span className="swatch" style={{ background: COLORS[i] }} />
            ) : part === "cheer" ? (
              <span className="cheer-option">
                <Avatar avatar={{ ...value, cheer: i }} pose="celebrate" />
                <span aria-hidden="true">{fi.join.cheers[i]}</span>
              </span>
            ) : (
              <Avatar avatar={{ ...value, [part]: i }} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
