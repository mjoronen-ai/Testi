import { useState } from "react";
import { AVATAR_PARTS, OPTIONS_PER_PART, randomAvatar, type Avatar as AvatarData, type AvatarPart } from "../../../shared/avatar.ts";
import { fi } from "../../../shared/i18n/fi.ts";
import { random } from "../net.ts";
import { Button } from "../ui/common.tsx";
import { Avatar } from "./Avatar.tsx";
import { COLORS } from "./parts.tsx";

export function Editor({ value, onChange }: { value: AvatarData; onChange: (avatar: AvatarData) => void }) {
  const [part, setPart] = useState<AvatarPart>("body");
  const options = Array.from({ length: OPTIONS_PER_PART }, (_, i) => i);
  return (
    <div className="editor">
      <div className="editor-top">
        <Avatar avatar={value} />
        <Button onClick={() => onChange(randomAvatar(random))}>🎲 {fi.join.reroll}</Button>
      </div>
      <div className="editor-tabs" role="tablist">
        {AVATAR_PARTS.map((p) => (
          <Button key={p} role="tab" aria-selected={p === part} aria-pressed={p === part} onClick={() => setPart(p)}>
            {fi.join.parts[p]}
          </Button>
        ))}
      </div>
      <div className="editor-options" role="group" aria-label={fi.join.parts[part]}>
        {options.map((i) => (
          <button
            key={i}
            type="button"
            className="editor-option"
            aria-pressed={value[part] === i}
            aria-label={fi.join.option(fi.join.parts[part], i + 1)}
            onClick={() => onChange({ ...value, [part]: i })}
          >
            {part === "color" ? (
              <span className="swatch" style={{ background: COLORS[i] }} />
            ) : (
              <Avatar avatar={{ ...value, [part]: i }} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
